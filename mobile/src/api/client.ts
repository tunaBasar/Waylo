import type { ApiEnvelope, AuthData } from './types';
import type { TokenStore } from './tokenStore';

/** Non-2xx or success:false response. status 0 + code NETWORK means the server was unreachable. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string | null, readonly details: Record<string, unknown> | null = null) {
    super(message);
    this.name = 'ApiError';
  }
  get isNetwork() { return this.status === 0; }
  /** The device has no connection (not a server that stays silent): only then "Çevrimdışısınız" is true. */
  get isOffline() { return this.status === 0 && this.code !== 'TIMEOUT'; }
}

/** The answer of a POST was lost (no connection, no answer, gateway down): the action may still have been done. */
export const lostAnswer = (e: unknown): boolean => e instanceof ApiError && (e.status === 0 || e.code === 'SERVICE_UNAVAILABLE');
/** Shown after such a loss once the screen has loaded the stored state again (pay, accept, cancel). */
export const RELOADED_AFTER_DROP_TEXT = 'Bağlantı koptu, yanıt gelmedi. Güncel durumu yeniden yükledik, aşağıda görüyorsunuz.';

export interface ApiClientOptions {
  baseUrl: string;
  tokens: TokenStore;
  fetchImpl?: typeof fetch;
  /** Called when refresh failed and the session was cleared. */
  onSessionExpired?: () => void;
  /** A GET without an answer after this long ends like an unreachable server (default 45 s, PERSONA-FIXES 14.2). */
  getTimeoutMs?: number;
}

export interface ApiClient {
  get<T>(path: string): Promise<T>;
  /** GET that also returns one response header (flight search: X-Waylo-Partial). */
  getWithHeader<T>(path: string, name: string): Promise<{ data: T; header: string | null }>;
  post<T>(path: string, body?: unknown): Promise<T>;
  /** Authenticated multipart POST (the runtime sets the boundary Content-Type). */
  postForm<T>(path: string, form: FormData): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  del<T>(path: string, body?: unknown): Promise<T>;
  /** Unauthenticated envelope call (login/register/...), returns data. */
  publicPost<T>(path: string, body?: unknown): Promise<T>;
  /** Unauthenticated envelope GET (email verification). */
  publicGet<T>(path: string): Promise<T>;
  refresh(): Promise<boolean>;
  tokens: TokenStore;
}

/** Gateway 502/503/504 without a backend message (a service is down or restarting): never show the English reason phrase. */
export const SERVICE_UNAVAILABLE_MESSAGE = 'Servis şu an yanıt vermiyor (yeniden başlıyor olabilir). Biraz sonra tekrar deneyin.';

/** PERSONA-FIXES 14.2: shown when a GET got no answer in time. */
export const NO_ANSWER_MESSAGE = 'Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.';
export const GET_TIMEOUT_MS = 45_000;

/**
 * PERSONA-FIXES 14.2: a GET that gets no answer in `ms` ends as ApiError(status 0, code TIMEOUT); any other failure is
 * rethrown as it is. AbortController plus a timer that is always cleared (no AbortSignal.timeout on Hermes). GET only.
 */
export async function fetchGetWithTimeout(doFetch: typeof fetch, url: string, init: RequestInit = {}, ms: number = GET_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, ms);
  try {
    return await doFetch(url, { ...init, signal: controller.signal });
  } catch (e) {
    if (timedOut) throw new ApiError(NO_ANSWER_MESSAGE, 0, 'TIMEOUT');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function toError(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as { message?: string; error?: string; code?: string; details?: Record<string, unknown> | null } | null;
  // A service may send SERVICE_UNAVAILABLE with an English message: the customer always reads the Turkish sentence.
  if ((body?.code ?? body?.error) === 'SERVICE_UNAVAILABLE' || ((res.status === 502 || res.status === 503 || res.status === 504) && !body?.message)) {
    return new ApiError(SERVICE_UNAVAILABLE_MESSAGE, res.status, 'SERVICE_UNAVAILABLE');
  }
  return new ApiError(body?.message || res.statusText || `HTTP ${res.status}`, res.status, body?.code ?? body?.error ?? null, body?.details ?? null);
}

export function createApiClient(opts: ApiClientOptions): ApiClient {
  const doFetch: typeof fetch = opts.fetchImpl ?? ((...a) => fetch(...a));
  let refreshPromise: Promise<boolean> | null = null;

  async function send(path: string, method: string, body: unknown, auth: boolean): Promise<Response> {
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    const headers: Record<string, string> = isForm ? {} : { 'Content-Type': 'application/json' };
    if (auth) {
      const t = await opts.tokens.get();
      if (t) headers.Authorization = `Bearer ${t.token}`;
    }
    const url = `${opts.baseUrl}${path}`;
    const init: RequestInit = { method, headers, ...(body === undefined ? {} : { body: isForm ? (body as FormData) : JSON.stringify(body) }) };
    try {
      // Only a GET is cut off: a POST may have moved money and waits for the gateway (14.2).
      return method === 'GET' ? await fetchGetWithTimeout(doFetch, url, init, opts.getTimeoutMs) : await doFetch(url, init);
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError('Sunucuya bağlanılamıyor. Bağlantınızı kontrol edin.', 0, 'NETWORK');
    }
  }

  /** Single-flight refresh, same contract as the web client: POST /api/auth/refresh {refreshToken}. */
  function refresh(): Promise<boolean> {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      try {
        const t = await opts.tokens.get();
        if (!t) return false;
        const res = await send('/api/auth/refresh', 'POST', { refreshToken: t.refreshToken }, false);
        if (!res.ok) return false;
        const env = (await res.json()) as ApiEnvelope<AuthData | null>;
        if (env.success && env.data?.token && env.data.refreshToken) {
          await opts.tokens.set({ token: env.data.token, refreshToken: env.data.refreshToken });
          return true;
        }
        return false;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
    return refreshPromise;
  }

  async function parse<T>(res: Response): Promise<T> {
    if (!res.ok) throw await toError(res);
    const text = await res.text();
    if (!text) return undefined as T;
    const env = JSON.parse(text) as ApiEnvelope<T>;
    // Plain bodies without an envelope (GET /api/hotels/{id}/tourism-certificate) are returned as they are.
    if (env && typeof env === 'object' && !('success' in env)) return env as unknown as T;
    if (env.success === false) throw new ApiError(env.message || 'İşlem başarısız', res.status, env.code ?? null);
    return env.data;
  }

  async function request<T>(path: string, method: string, body?: unknown): Promise<T> {
    let res = await send(path, method, body, true);
    if (res.status === 401) {
      if (await refresh()) {
        res = await send(path, method, body, true);
      }
      if (res.status === 401) {
        await opts.tokens.clear();
        opts.onSessionExpired?.();
      }
    }
    return parse<T>(res);
  }

  return {
    tokens: opts.tokens,
    refresh,
    get: (p) => request(p, 'GET'),
    getWithHeader: async <T,>(p: string, name: string) => {
      let res = await send(p, 'GET', undefined, true);
      if (res.status === 401) {
        if (await refresh()) res = await send(p, 'GET', undefined, true);
        if (res.status === 401) {
          await opts.tokens.clear();
          opts.onSessionExpired?.();
        }
      }
      const header = res.headers.get(name);
      return { data: await parse<T>(res), header };
    },
    post: (p, b) => request(p, 'POST', b ?? {}),
    postForm: (p, f) => request(p, 'POST', f),
    patch: (p, b) => request(p, 'PATCH', b ?? {}),
    put: (p, b) => request(p, 'PUT', b ?? {}),
    del: (p, b) => request(p, 'DELETE', b),
    publicPost: async (p, b) => parse(await send(p, 'POST', b ?? {}, false)),
    publicGet: async (p) => parse(await send(p, 'GET', undefined, false)),
  };
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message: string | null;
  timestamp: string;
}

let refreshPromise: Promise<boolean> | null = null;

/**
 * lib/session-share plugs in here (AuthProvider): the browser-wide refresh lock and the "new tokens" message to the
 * other tabs. Without it (tests, server) a refresh runs alone. Kept as a hook so api.ts stays import-free.
 */
let refreshGate: (seen: string | null, run: () => Promise<boolean>) => Promise<boolean> = (_seen, run) => run();
let announceTokens: (oldRefresh: string, token: string, refresh: string) => void = () => {};
export function setRefreshSharing(gate: typeof refreshGate, announce: typeof announceTokens): void {
  refreshGate = gate;
  announceTokens = announce;
}

/**
 * DECISIONS-3112-CONTRACT 9: the sentences api.ts makes itself (connection, timeout, closed sales) in the chosen
 * language. LanguageProvider sets the translator; without it (tests, server) the Turkish text stays. Import-free on purpose.
 */
let apiText: (text: string) => string = text => text;
export function setApiText(fn: (text: string) => string): void { apiText = fn; }

/**
 * D73 "Beni hatırla": the session (user, access and refresh token) lives in localStorage when remembered and in
 * sessionStorage otherwise, so closing the browser ends it. Only one of the two holds a session at a time.
 */
export const SESSION_KEYS = ['waylo_user', 'waylo_token', 'waylo_refresh'] as const;
export type SessionKey = typeof SESSION_KEYS[number];

function browserStorage(kind: 'local' | 'session'): Storage | null {
  try {
    return (kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage) ?? null;
  } catch {
    return null;
  }
}

/** The storage that holds the current session: sessionStorage when it has one, otherwise localStorage. */
export function sessionArea(): Storage | null {
  const session = browserStorage('session');
  if (session && (session.getItem('waylo_refresh') !== null || session.getItem('waylo_token') !== null)) {
    return session;
  }
  return browserStorage('local');
}

export function getSessionItem(key: SessionKey): string | null {
  return sessionArea()?.getItem(key) ?? null;
}

export function setSessionItem(key: SessionKey, value: string): void {
  sessionArea()?.setItem(key, value);
}

/** Removes the session from both storages (logout, expired session, before a new login). */
export function clearSession(): void {
  for (const storage of [browserStorage('local'), browserStorage('session')]) {
    for (const key of SESSION_KEYS) storage?.removeItem(key);
  }
}

/** Stores a new session in one storage only: localStorage when remembered, sessionStorage otherwise. */
export function saveSession(values: Record<SessionKey, string>, remember: boolean): void {
  clearSession();
  const target = browserStorage(remember ? 'local' : 'session') ?? browserStorage('local');
  for (const key of SESSION_KEYS) target?.setItem(key, values[key]);
}

export async function refreshAccessToken(): Promise<boolean> {
  if (refreshPromise) {
    return refreshPromise;
  }

  // A sessionStorage session lives in several tabs (lib/session-share): one refresh at a time, browser-wide
  const seen = getSessionItem('waylo_refresh');
  refreshPromise = refreshGate(seen, async () => {
    try {
      const refreshToken = getSessionItem('waylo_refresh');
      if (!refreshToken) {
        return false;
      }

      const res = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });

      if (!res.ok) {
        return false;
      }

      const data = await res.json();

      if (data.success && data.data) {
        setSessionItem('waylo_token', data.data.token);
        setSessionItem('waylo_refresh', data.data.refreshToken);
        announceTokens(refreshToken, data.data.token, data.data.refreshToken);
        return true;
      }

      return false;
    } catch {
      return false;
    }
  }).finally(() => { refreshPromise = null; });

  return refreshPromise;
}

function getAuthHeaders(json = true): Record<string, string> {
  const headers: Record<string, string> = json ? { 'Content-Type': 'application/json' } : {};
  if (typeof window !== 'undefined') {
    const token = getSessionItem('waylo_token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }
  return headers;
}

/** Sends with the auth headers; a 401 refreshes the token once and retries. Non-2xx answers throw ApiError. */
async function send(path: string, options?: RequestInit): Promise<Response> {
  // Multipart bodies must not carry the JSON Content-Type: the browser sets multipart/form-data with the boundary.
  const json = !(typeof FormData !== 'undefined' && options?.body instanceof FormData);
  const res = await safeFetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...getAuthHeaders(json),
      ...options?.headers,
    },
  });

  // Handle 401 - expired/invalid token
  if (res.status === 401 && typeof window !== 'undefined' && !path.startsWith('/api/auth/')) {
    const refreshed = await refreshAccessToken();

    if (refreshed) {
      // Retry the original request once with the new token
      const retryRes = await safeFetch(`${API_BASE}${path}`, {
        ...options,
        headers: {
          ...getAuthHeaders(json),
          ...options?.headers,
        },
      });

      if (retryRes.status === 401) {
        clearSession();
        Object.assign(window.location, { href: '/login' });
      }

      if (!retryRes.ok) {
        throw await toApiError(retryRes);
      }

      return retryRes;
    }

    // Refresh failed - clear session and redirect
    clearSession();
    Object.assign(window.location, { href: '/login' });
  }

  if (!res.ok) {
    throw await toApiError(res);
  }

  return res;
}

/** Fired after every successful admin decision (non-GET under /api/admin/): "Bekleyen işler" and the badges reload. */
export const ADMIN_CHANGED_EVENT = 'waylo:admin-changed';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const body = await parseBody<T>(await send(path, options));
  if (options?.method && options.method !== 'GET' && path.startsWith('/api/admin/') && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ADMIN_CHANGED_EVENT));
  }
  return body;
}

/**
 * Error thrown for non-2xx responses. Keeps the HTTP status and the backend error code so callers
 * can branch on facts (e.g. 409 CONCURRENT_MODIFICATION) instead of matching message text.
 * Still an Error, so existing `err.message` callers keep working.
 */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string | null, readonly body: Record<string, unknown> | null = null) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Same text as ADMIN_PURCHASE_MESSAGE in surface.ts (duplicated: api.ts must stay import-free for its unit test). */
export const ADMIN_CANNOT_PURCHASE_MESSAGE = 'Platform yöneticisi hesabı ile satın alma yapılamaz, müşteri hesabı kullanın.';

/** Shown for COMMISSION_RATE_MISSING: customers must never see internal commission wording. */
export const SALES_CLOSED_MESSAGE = 'Bu ürün şu anda satışa kapalı. Lütfen daha sonra tekrar deneyin veya destek ile iletişime geçin.';

/** Gateway 502/503/504 without a backend message (a service is down or restarting): never show the English reason phrase. */
export const SERVICE_UNAVAILABLE_MESSAGE = 'Servis şu an yanıt vermiyor (yeniden başlıyor olabilir). Biraz sonra tekrar deneyin.';

async function toApiError(res: Response): Promise<ApiError> {
  const body = await res.json().catch(() => null) as { message?: string; error?: string } | null;
  if (res.status === 403 && body?.error === 'ADMIN_CANNOT_PURCHASE') {
    return new ApiError(apiText(ADMIN_CANNOT_PURCHASE_MESSAGE), 403, 'ADMIN_CANNOT_PURCHASE');
  }
  if (body?.error === 'COMMISSION_RATE_MISSING') {
    return new ApiError(apiText(SALES_CLOSED_MESSAGE), res.status, 'COMMISSION_RATE_MISSING');
  }
  // A service that says SERVICE_UNAVAILABLE may send an English message: the customer always reads the Turkish sentence.
  if (body?.error === 'SERVICE_UNAVAILABLE' || ((res.status === 502 || res.status === 503 || res.status === 504) && !body?.message)) {
    return new ApiError(apiText(SERVICE_UNAVAILABLE_MESSAGE), res.status, 'SERVICE_UNAVAILABLE', body as Record<string, unknown> | null);
  }
  return new ApiError(body?.message || res.statusText || `HTTP ${res.status}`, res.status, body?.error ?? null, body as Record<string, unknown> | null);
}

/** 204 No Content (e.g. DELETE) has no body; res.json() would throw on it. */
async function parseBody<T>(res: Response): Promise<T> {
  const text = await res.text();
  const body = text ? JSON.parse(text) : undefined;
  // A 2xx envelope with success=false is a failure, never a success.
  if (body && typeof body === 'object' && (body as { success?: unknown }).success === false) {
    const b = body as { message?: string; error?: string } & Record<string, unknown>;
    throw new ApiError(b.message || apiText('İşlem tamamlanamadı'), res.status, b.error ?? 'UNSUCCESSFUL', b);
  }
  return body as T;
}

/** PERSONA-FIXES 14.2: a GET with no answer after this long ends like an unreachable server. */
export const apiConfig = { getTimeoutMs: 45_000 };
/** After a lost answer to a POST that may have done its work (pay, accept, cancel): the page reloads first, then says this. */
export const RELOADED_AFTER_DROP_TEXT = 'Bağlantı koptu, yanıt gelmedi. Güncel durumu yeniden yükledik, aşağıda görüyorsunuz.';
export const GET_TIMEOUT_MESSAGE = 'Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.';

/**
 * The sentence for a failure that is no business answer: the server could not be reached (status 0, code NETWORK), did
 * not answer in time (TIMEOUT) or the gateway said 502/503/504 without a message (SERVICE_UNAVAILABLE). null for
 * everything else, so the mapping helpers (flightErrorMessage, busErrorMessage, errorToMessage, hotelErrorText) can say
 * it first and keep their business codes for the rest. Self-contained: tests copy this function.
 */
export function connectionErrorText(err: unknown): string | null {
  const e = (err && typeof err === 'object' ? err : null) as { status?: unknown; code?: unknown; message?: unknown } | null;
  if (!e || !(e.status === 0 || e.code === 'TIMEOUT' || e.code === 'SERVICE_UNAVAILABLE')) return null;
  // The gateway's code can come with an English body message from a service: always the Turkish sentence for it.
  if (e.code === 'SERVICE_UNAVAILABLE') return apiText(SERVICE_UNAVAILABLE_MESSAGE);
  // Status 0 is made by api.ts itself, its message is already Turkish.
  if (typeof e.message === 'string' && e.message.trim()) return e.message;
  return apiText(e.code === 'TIMEOUT' ? 'Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.' : 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
}

/**
 * fetch that turns a thrown network failure into a typed ApiError. A GET also ends after `apiConfig.getTimeoutMs`
 * (AbortController plus timer, cleared when the answer arrives); a caller's own signal keeps working. POST, PUT,
 * PATCH and DELETE never time out here: a POST may have moved money and waits for the gateway.
 */
/** HIZ 01.01.2027: start times of the requests still waiting for an answer (components/SlowNetworkNotice reads them). */
const pending = new Map<number, number>();
let pendingSeq = 0;
/** Milliseconds the oldest unanswered request has been waiting, 0 when none waits. */
export function slowestPendingMs(now: number = Date.now()): number {
  let oldest = now;
  for (const at of pending.values()) oldest = Math.min(oldest, at);
  return now - oldest;
}

async function safeFetch(url: string, init?: RequestInit): Promise<Response> {
  const id = ++pendingSeq;
  pending.set(id, Date.now());
  try {
    return await safeFetchNow(url, init);
  } finally {
    pending.delete(id);
  }
}

async function safeFetchNow(url: string, init?: RequestInit): Promise<Response> {
  const isGet = !init?.method || init.method.toUpperCase() === 'GET';
  if (!isGet) {
    try {
      return await fetch(url, init);
    } catch {
      throw new ApiError(apiText('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.'), 0, 'NETWORK');
    }
  }
  const controller = new AbortController();
  const outer = init?.signal;
  const onOuterAbort = () => controller.abort();
  if (outer) { if (outer.aborted) controller.abort(); else outer.addEventListener('abort', onOuterAbort, { once: true }); }
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, apiConfig.getTimeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) throw new ApiError(apiText(GET_TIMEOUT_MESSAGE), 0, 'TIMEOUT');
    if (outer?.aborted) throw err;
    throw new ApiError(apiText('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.'), 0, 'NETWORK');
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', onOuterAbort);
  }
}

export const api = {
  get: <T>(path: string) => request<ApiResponse<T>>(path),
  /**
   * GET of a paged list plus its X-Total-Count header (flight list). Same auth, refresh and error handling as get();
   * total is null when the header is missing or not a number. The gateway exposes the header to the browser (CORS).
   */
  getWithTotal: async <T>(path: string): Promise<{ body: ApiResponse<T[]> | undefined; total: number | null }> => {
    const res = await send(path);
    const header = res.headers.get('X-Total-Count');
    const body = await parseBody<ApiResponse<T[]> | undefined>(res);
    const total = header === null || header.trim() === '' ? NaN : Number(header);
    return { body, total: Number.isFinite(total) ? total : null };
  },
  /** GET that also returns one response header (flight search: X-Waylo-Partial). Same auth, refresh and errors as get(). */
  getWithHeader: async <T>(path: string, name: string): Promise<{ body: ApiResponse<T>; header: string | null }> => {
    const res = await send(path);
    return { header: res.headers.get(name), body: await parseBody<ApiResponse<T>>(res) };
  },
  /** POST that also returns the HTTP status (201 created vs 200 already existing). Same auth, refresh and errors as post(). */
  postWithStatus: async <T>(path: string, body: unknown): Promise<{ status: number; body: ApiResponse<T> }> => {
    const res = await send(path, { method: 'POST', body: JSON.stringify(body) });
    return { status: res.status, body: await parseBody<ApiResponse<T>>(res) };
  },
  post: <T>(path: string, body: unknown, headers?: Record<string, string>) =>
    request<ApiResponse<T>>(path, { method: 'POST', body: JSON.stringify(body), ...(headers ? { headers } : {}) }),
  /**
   * Multipart upload (documents). Never pass FormData to post(): JSON.stringify turns it into "{}" and the JSON
   * Content-Type makes the service answer 415 (car and bus partners could not upload any document, 2026-11-26).
   */
  postForm: <T>(path: string, form: FormData) =>
    request<ApiResponse<T>>(path, { method: 'POST', body: form }),
  /** Binary download (documents, files). api.get() parses JSON and would break on PDF bytes. */
  getBlob: async (path: string): Promise<Blob> => {
    const res = await safeFetch(`${API_BASE}${path}`, { headers: getAuthHeaders(false) });
    if (!res.ok) throw await toApiError(res);
    return res.blob();
  },
  put: <T>(path: string, body: unknown) =>
    request<ApiResponse<T>>(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) =>
    request<ApiResponse<T>>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  del: (path: string, body?: unknown) => request(path, { method: 'DELETE', ...(body === undefined ? {} : { body: JSON.stringify(body) }) }),
};
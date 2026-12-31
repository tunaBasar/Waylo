import { ApiError, createApiClient, SERVICE_UNAVAILABLE_MESSAGE } from '../src/api/client';
import { createMemoryTokenStore } from '../src/api/tokenStore';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const env = (data: unknown) => ({ success: true, data, message: null });

function setup(responses: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return responses(url, init);
  }) as unknown as typeof fetch;
  const tokens = createMemoryTokenStore({ token: 'old', refreshToken: 'r1' });
  const onSessionExpired = jest.fn();
  const client = createApiClient({ baseUrl: 'http://x', tokens, fetchImpl, onSessionExpired });
  return { client, calls, tokens, onSessionExpired };
}

describe('api client', () => {
  it('unwraps the {success,data} envelope and sends the bearer token', async () => {
    const { client, calls } = setup(() => json(200, env({ a: 1 })));
    await expect(client.get('/api/me')).resolves.toEqual({ a: 1 });
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer old');
  });

  it('refreshes once on 401, stores new tokens, retries the request', async () => {
    let n = 0;
    const { client, calls, tokens } = setup((url) => {
      if (url.endsWith('/api/auth/refresh')) return json(200, env({ token: 'new', refreshToken: 'r2' }));
      return n++ === 0 ? json(401, { message: 'expired' }) : json(200, env('ok'));
    });
    await expect(client.get('/api/orders')).resolves.toBe('ok');
    expect(calls.map((c) => c.url)).toEqual(['http://x/api/orders', 'http://x/api/auth/refresh', 'http://x/api/orders']);
    expect(JSON.parse(calls[1].init.body as string)).toEqual({ refreshToken: 'r1' });
    expect(await tokens.get()).toEqual({ token: 'new', refreshToken: 'r2' });
    expect((calls[2].init.headers as Record<string, string>).Authorization).toBe('Bearer new');
  });

  it('clears the session and signals expiry when refresh fails', async () => {
    const { client, tokens, onSessionExpired } = setup((url) =>
      url.endsWith('/api/auth/refresh') ? json(401, { message: 'bad' }) : json(401, { message: 'expired' }));
    await expect(client.get('/api/orders')).rejects.toMatchObject({ status: 401 });
    expect(await tokens.get()).toBeNull();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('shares a single refresh between concurrent 401s', async () => {
    let refreshes = 0;
    const { client } = setup((url, init) => {
      if (url.endsWith('/api/auth/refresh')) { refreshes++; return json(200, env({ token: 'new', refreshToken: 'r2' })); }
      return (init.headers as Record<string, string>).Authorization === 'Bearer old' ? json(401, {}) : json(200, env(1));
    });
    await Promise.all([client.get('/a'), client.get('/b')]);
    expect(refreshes).toBe(1);
  });

  it('maps error envelopes to ApiError with status and code', async () => {
    const { client } = setup(() => json(409, { message: 'Dolu', error: 'CONFLICT' }));
    const err: unknown = await client.post('/api/orders/package', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ message: 'Dolu', status: 409, code: 'CONFLICT' });
  });

  it('turns success:false on a 200 into an ApiError', async () => {
    const { client } = setup(() => json(200, { success: false, message: 'Hatali sifre', data: null, code: 'BAD_CREDENTIALS' }));
    await expect(client.publicPost('/api/auth/login', {})).rejects.toMatchObject({ message: 'Hatali sifre', code: 'BAD_CREDENTIALS' });
  });

  it('reports network failures as status 0', async () => {
    const tokens = createMemoryTokenStore(null);
    const client = createApiClient({ baseUrl: 'http://x', tokens, fetchImpl: (async () => { throw new TypeError('fail'); }) as unknown as typeof fetch });
    const err = (await client.get("/x").catch((e: unknown) => e)) as ApiError;
    expect(err.isNetwork).toBe(true);
  });

  it('maps a gateway 502/503/504 without a backend message to the Turkish text, never the English phrase', async () => {
    // Body the gateway really sends while a service restarts (2026-11-27, flight-service stopped).
    for (const [status, phrase] of [[502, 'Bad Gateway'], [503, 'Service Unavailable'], [504, 'Gateway Timeout']] as const) {
      const { client } = setup(() => json(status, { timestamp: '2026-11-27T10:04:01.457Z', path: '/api/flights', status, error: phrase, requestId: 'b801c890-259' }));
      await expect(client.get('/api/flights/search')).rejects.toMatchObject({ status, code: 'SERVICE_UNAVAILABLE', message: SERVICE_UNAVAILABLE_MESSAGE });
    }
  });

  it('keeps the backend message and code on a 503 that has one', async () => {
    const { client } = setup(() => json(503, { message: 'Odeme servisi su an kullanilamiyor', error: 'PAYMENT_SERVICE_UNAVAILABLE' }));
    await expect(client.get('/api/orders')).rejects.toMatchObject({ status: 503, code: 'PAYMENT_SERVICE_UNAVAILABLE', message: 'Odeme servisi su an kullanilamiyor' });
  });
});

describe('GET without an answer (PERSONA-FIXES 14.2)', () => {
  const silent = ((_url: string, init: RequestInit) => new Promise((_res, rej) => {
    init.signal?.addEventListener('abort', () => rej(new Error('aborted')));
  })) as unknown as typeof fetch;
  const make = (fetchImpl: typeof fetch) => createApiClient({ baseUrl: 'http://x', tokens: createMemoryTokenStore({ token: 't', refreshToken: 'r' }), fetchImpl, getTimeoutMs: 20 });

  it('ends like an unreachable server with its own text, not "çevrimdışı"', async () => {
    const err = await make(silent).get('/api/slow').catch((e: unknown) => e) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(0);
    expect(err.isNetwork).toBe(true);
    expect(err.isOffline).toBe(false);
    expect(err.code).toBe('TIMEOUT');
    expect(err.message).toBe('Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.');
  });

  it('a real connection failure stays offline', async () => {
    const err = await make((async () => { throw new TypeError('x'); }) as unknown as typeof fetch).get('/api/x').catch((e: unknown) => e) as ApiError;
    expect(err.isOffline).toBe(true);
  });

  it('only GET is cut off: a POST keeps waiting for the gateway and carries no signal', async () => {
    let signal: unknown = 'unset';
    const slowPost = ((_u: string, init: RequestInit) => { signal = init.signal; return new Promise((res) => setTimeout(() => res(json(200, env({ ok: 1 }))), 60)); }) as unknown as typeof fetch;
    await expect(make(slowPost).post('/api/orders', {})).resolves.toEqual({ ok: 1 });
    expect(signal).toBeUndefined();
  });

  it('a fast answer clears the timer (no late abort)', async () => {
    jest.useFakeTimers();
    try {
      const c = make((async () => json(200, env({ a: 1 }))) as unknown as typeof fetch);
      await expect(c.get('/api/fast')).resolves.toEqual({ a: 1 });
      expect(jest.getTimerCount()).toBe(0);
    } finally { jest.useRealTimers(); }
  });
});

describe('SERVICE_UNAVAILABLE with an English body message (PERSONA-FIXES 14)', () => {
  it('the customer reads the Turkish sentence, whatever the service sent', async () => {
    const tokens = createMemoryTokenStore({ token: 't', refreshToken: 'r' });
    const client = createApiClient({ baseUrl: 'http://x', tokens, fetchImpl: (async () => json(503, { code: 'SERVICE_UNAVAILABLE', message: 'Order service returned HTTP 500' })) as unknown as typeof fetch });
    const err = await client.get('/api/x').catch((e: unknown) => e) as ApiError;
    expect(err.status).toBe(503);
    expect(err.code).toBe('SERVICE_UNAVAILABLE');
    expect(err.message).toBe(SERVICE_UNAVAILABLE_MESSAGE);
  });
});

import { barItemForRoute, isSearchRoute } from '@/components/bottomBarMap';
import { calendarQueryString, discoverHotels, discoverQueryString, totalFromHeader } from '@/features/hotels/api';

jest.mock('expo-secure-store', () => ({}));

describe('discover maxPrice', () => {
  it('is sent only when set', () => {
    expect(discoverQueryString({ city: 'Antalya', adults: 2, page: 0, size: 10, sort: 'price', maxPrice: 3000 })).toContain('maxPrice=3000');
    expect(discoverQueryString({ city: 'Antalya', adults: 2, page: 0, size: 10, sort: 'price' })).not.toContain('maxPrice');
  });
});

describe('bottom bar map with the planner (D103)', () => {
  it('plan and the product screens are Ana Sayfa, hotels is Keşfet', () => {
    for (const r of ['plan', 'flights', 'cars', 'bus', 'cart']) expect(barItemForRoute(r)).toBe('home');
    expect(barItemForRoute('hotels')).toBe('explore');
    expect(isSearchRoute('plan')).toBe(true);
    expect(barItemForRoute('orders')).toBe('trips');
  });
});

describe('discover / calendar calls', () => {
  it('query strings', () => {
    expect(discoverQueryString({ city: 'İzmir', adults: 2, page: 1, size: 10, sort: 'rating' }))
      .toBe('city=%C4%B0zmir&adults=2&page=1&size=10&sort=rating');
    expect(calendarQueryString({ from: '2026-12-01', days: 60, adults: 3 })).toBe('from=2026-12-01&days=60&adults=3&rooms=1');
  });
  it('X-Total-Count parsing', () => {
    expect(totalFromHeader('42')).toBe(42);
    expect(totalFromHeader(null)).toBeNull();
    expect(totalFromHeader('x')).toBeNull();
  });
  it('reads items and the total header', async () => {
    const fetchImpl = jest.fn(async () => new Response(JSON.stringify({ success: true, data: [{ id: 'h1' }], message: null }), { status: 200, headers: { 'X-Total-Count': '11' } }));
    const r = await discoverHotels({ city: 'Ankara', adults: 2, page: 0, size: 10, sort: 'price' }, fetchImpl as unknown as typeof fetch);
    expect(r.total).toBe(11);
    expect(r.items.map((h) => h.id)).toEqual(['h1']);
    expect(String((fetchImpl.mock.calls[0] as unknown[])[0])).toContain('/api/hotels/discover?city=Ankara&adults=2&page=0&size=10&sort=price');
  });
  it('maps API errors and network failures', async () => {
    const bad = jest.fn(async () => new Response(JSON.stringify({ success: false, message: 'Şehir gerekli', code: 'CITY_REQUIRED' }), { status: 400 }));
    await expect(discoverHotels({ city: ' ', adults: 2, page: 0, size: 10, sort: 'price' }, bad as unknown as typeof fetch))
      .rejects.toMatchObject({ status: 400, code: 'CITY_REQUIRED', message: 'Şehir gerekli' });
    const down = jest.fn(async () => { throw new TypeError('fail'); });
    await expect(discoverHotels({ city: 'A', adults: 2, page: 0, size: 10, sort: 'price' }, down as unknown as typeof fetch))
      .rejects.toMatchObject({ status: 0, code: 'NETWORK' });
  });
});

describe('discoverHotels without an answer (PERSONA-FIXES 14.2)', () => {
  it('ends after the limit like an unreachable server, with its own text', async () => {
    const silent = ((_u: string, init: RequestInit) => new Promise((_res, rej) => {
      init.signal?.addEventListener('abort', () => rej(new Error('aborted')));
    })) as unknown as typeof fetch;
    const err = await discoverHotels({ city: 'Antalya', adults: 2, page: 0, size: 10, sort: 'price' }, silent, 20).catch((e: unknown) => e) as { status: number; code: string; isNetwork: boolean; isOffline: boolean; message: string };
    expect(err.status).toBe(0);
    expect(err.code).toBe('TIMEOUT');
    expect(err.isNetwork).toBe(true);
    expect(err.isOffline).toBe(false);
    expect(err.message).toBe('Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.');
  });
});

describe('discoverHotels with SERVICE_UNAVAILABLE and an English message', () => {
  it('reads the Turkish sentence', async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ success: false, code: 'SERVICE_UNAVAILABLE', message: 'Order service returned HTTP 500' }), { status: 503, headers: { 'Content-Type': 'application/json' } })) as unknown as typeof fetch;
    await expect(discoverHotels({ city: 'Antalya', adults: 2, page: 0, size: 10, sort: 'price' }, fetchImpl))
      .rejects.toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE', message: 'Servis şu an yanıt vermiyor (yeniden başlıyor olabilir). Biraz sonra tekrar deneyin.' });
  });
});

import { addRecentHotel, MAX_RECENT_HOTELS, parseRecentHotels, recentHotelLabel, type RecentHotel } from '@/features/recentHotels/helpers';

const e = (n: number, o: Partial<RecentHotel> = {}): RecentHotel => ({ hotelId: `h${n}`, name: `Otel ${n}`, city: 'İstanbul', coverUrl: null, viewedAt: '2026-11-29T10:00:00Z', ...o });

describe('recent hotels helpers', () => {
  it('adds newest first and limits to 10', () => {
    let l: RecentHotel[] = [];
    for (let i = 1; i <= 12; i++) l = addRecentHotel(l, e(i));
    expect(l).toHaveLength(MAX_RECENT_HOTELS);
    expect(l[0].hotelId).toBe('h12');
    expect(l[9].hotelId).toBe('h3');
  });
  it('moves a repeated view to the front without duplicating', () => {
    const l = addRecentHotel([e(1), e(2), e(3)], e(3, { name: 'Yeni ad' }));
    expect(l.map((x) => x.hotelId)).toEqual(['h3', 'h1', 'h2']);
    expect(l[0].name).toBe('Yeni ad');
  });
  it('parse: malformed storage is empty', () => {
    expect(parseRecentHotels(null)).toEqual([]);
    expect(parseRecentHotels('{oops')).toEqual([]);
    expect(parseRecentHotels('{"a":1}')).toEqual([]);
  });
  it('parse: skips bad items, dedupes, normalizes cover', () => {
    const raw = JSON.stringify([e(1, { coverUrl: 'http://x/p.jpg' }), { hotelId: 5 }, null, e(1), e(2, { coverUrl: null })]);
    const l = parseRecentHotels(raw);
    expect(l.map((x) => x.hotelId)).toEqual(['h1', 'h2']);
    expect(l[0].coverUrl).toBe('http://x/p.jpg');
    expect(l[1].coverUrl).toBeNull();
  });
  it('parse: keeps the cover credit, old entries have none', () => {
    const raw = JSON.stringify([e(1, { coverCredit: 'Fotoğraf: Ada · CC BY 2.0' }), e(2)]);
    const l = parseRecentHotels(raw);
    expect(l[0].coverCredit).toBe('Fotoğraf: Ada · CC BY 2.0');
    expect(l[1].coverCredit).toBeUndefined();
  });
  it('parse: caps at 10', () => {
    const raw = JSON.stringify(Array.from({ length: 15 }, (_, i) => e(i)));
    expect(parseRecentHotels(raw)).toHaveLength(10);
  });
  it('label', () => {
    expect(recentHotelLabel(e(1))).toBe('Son baktığınız otel: Otel 1, İstanbul');
  });
});

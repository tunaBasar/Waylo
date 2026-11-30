import { addRecent, chipLabel, chipText, dropPast, MAX_RECENT, parseRecent, type BusRecent, type CarRecent, type FlightRecent, type HotelRecent } from '@/features/recent/helpers';

const h = (o: Partial<HotelRecent> = {}): HotelRecent => ({ city: 'İstanbul', checkIn: '2026-12-06', checkOut: '2026-12-08', rooms: 1, adults: 2, childrenAges: [], ...o });
const f: FlightRecent = { from: 'IST', to: 'ADB', fromLabel: 'İstanbul', toLabel: 'İzmir', date: '2026-12-06' };
const c: CarRecent = { pickupBranchId: 'a', returnBranchId: 'a', pickupLabel: 'Antalya Havalimanı', returnLabel: 'Antalya Havalimanı', pickupAt: '2026-12-06T10:00:00', returnAt: '2026-12-09T10:00:00' };

const b: BusRecent = { fromCity: 'Ankara', toCity: 'İzmir', date: '2026-12-06' };

describe('recent searches helpers', () => {
  it('chip texts and labels', () => {
    expect(chipText('hotel', h())).toBe('İstanbul · 6-8 Ara · 2 yetişkin');
    expect(chipText('hotel', h({ checkIn: '2026-11-28' }))).toBe('İstanbul · 28 Kas-8 Ara · 2 yetişkin');
    expect(chipLabel('hotel', h())).toBe('Son arama: İstanbul, 6-8 Aralık, 2 yetişkin');
    expect(chipText('flight', f)).toBe('IST → ADB · 6 Ara');
    expect(chipText('car', c)).toBe('Antalya Havalimanı · 6 Ara 10:00');
    expect(chipLabel('car', c)).toContain('Son arama: Antalya Havalimanı, 6 Aralık 10:00');
  });
  it('flight adults: old entries mean 1, group shown in chip, separate entries, parsed back', () => {
    const two = { ...f, adults: 2 };
    expect(chipText('flight', two)).toBe('IST → ADB · 6 Ara · 2 yolcu');
    expect(chipLabel('flight', two)).toBe('Son arama: İstanbul - İzmir, 6 Aralık, 2 yolcu');
    expect(chipLabel('flight', f)).toBe('Son arama: İstanbul - İzmir, 6 Aralık');
    expect(addRecent('flight', [f], { ...f, adults: 1 })).toHaveLength(1);
    expect(addRecent('flight', [f], two)).toHaveLength(2);
    const raw = JSON.stringify({ flight: [f, two, { ...f, to: 'AYT', adults: 12 }, { ...f, to: 'ESB', adults: 'x' }] });
    expect(parseRecent(raw).flight).toEqual([f, two, { ...f, to: 'AYT' }, { ...f, to: 'ESB' }]);
  });
  it('bus chip, label, dedupe and past drop', () => {
    expect(chipText('bus', b)).toBe('Ankara → İzmir · 6 Ara');
    expect(chipLabel('bus', b)).toBe('Son arama: Ankara - İzmir, 6 Aralık');
    const l = addRecent('bus', addRecent('bus', [], b), { ...b, toCity: 'Bursa' });
    expect(addRecent('bus', l, b).map((x) => x.toCity)).toEqual(['İzmir', 'Bursa']);
    expect(dropPast('bus', [b], '2026-12-07')).toEqual([]);
    expect(dropPast('bus', [b], '2026-12-06')).toEqual([b]);
  });
  it('adds newest first, dedupes and limits', () => {
    let l: HotelRecent[] = [];
    for (let i = 1; i <= 7; i++) l = addRecent('hotel', l, h({ city: `C${i}` }));
    expect(l).toHaveLength(MAX_RECENT);
    expect(l[0].city).toBe('C7');
    l = addRecent('hotel', l, h({ city: 'C4' }));
    expect(l.map((x) => x.city)).toEqual(['C4', 'C7', 'C6', 'C5', 'C3']);
  });
  it('treats different guests as a different search', () => {
    const l = addRecent('hotel', [h()], h({ adults: 3 }));
    expect(l).toHaveLength(2);
  });
  it('drops past entries', () => {
    const l = [h({ checkIn: '2026-11-01' }), h({ checkIn: '2026-11-29' }), h({ checkIn: '2026-12-01' })];
    expect(dropPast('hotel', l, '2026-11-29').map((x) => x.checkIn)).toEqual(['2026-11-29', '2026-12-01']);
    expect(dropPast('car', [c], '2026-12-07')).toEqual([]);
  });
  it('parses malformed storage as empty', () => {
    const empty = { hotel: [], flight: [], car: [], bus: [] };
    expect(parseRecent(null)).toEqual(empty);
    expect(parseRecent('not json')).toEqual(empty);
    expect(parseRecent('[1]')).toEqual(empty);
    expect(parseRecent(JSON.stringify({ hotel: [{ city: 1 }, h()], flight: 'x', car: [c], bus: [{ fromCity: 'Ankara' }, b] }))).toEqual({ hotel: [h()], flight: [], car: [c], bus: [b] });
  });
});

import { addRecentPlace, MAX_RECENT_PLACES, parseRecentPlaces } from '@/features/recent/places';

const p = (value: string, title = value) => ({ key: `k-${value}`, title, value });

describe('recent places helpers', () => {
  it('adds newest first, moves a repeat to the front, caps the list', () => {
    let l = addRecentPlace([], p('IST', 'İstanbul'));
    l = addRecentPlace(l, p('ADB', 'İzmir'));
    l = addRecentPlace(l, p('IST', 'İstanbul'));
    expect(l.map((x) => x.value)).toEqual(['IST', 'ADB']);
    for (const v of ['A', 'B', 'C', 'D', 'E', 'F']) l = addRecentPlace(l, p(v));
    expect(l).toHaveLength(MAX_RECENT_PLACES);
    expect(l[0].value).toBe('F');
  });
  it('keeps kinds apart and drops malformed data', () => {
    const raw = JSON.stringify({ airport: [p('IST'), { key: 'x' }], busCity: [p('Ankara')], hotelCity: 'bad' });
    const s = parseRecentPlaces(raw);
    expect(s.airport.map((x) => x.value)).toEqual(['IST']);
    expect(s.busCity.map((x) => x.value)).toEqual(['Ankara']);
    expect(s.hotelCity).toEqual([]);
    expect(s.carCity).toEqual([]);
    expect(parseRecentPlaces('{oops')).toEqual({ hotelCity: [], airport: [], busCity: [], carCity: [] });
    expect(parseRecentPlaces(null).airport).toEqual([]);
  });
});

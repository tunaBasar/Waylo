/** D115 follow-up (FLIGHT-CHILDREN-CONTRACT 5): a family party survives recent searches, the trip context and planner flight legs. */
import { addRecent, chipLabel, chipText, flightRecentAgesField, flightRecentParty, flightRecentPartyText, parseRecent, type FlightRecent } from '@/features/recent/helpers';
import { flightLegOfferHref, flightQuery } from '@/features/plan/plan';
import { flightPrefill, mergeTrip, tripFlightAges } from '@/features/trip/trip';

const f: FlightRecent = { from: 'IST', to: 'ADB', fromLabel: 'İstanbul', toLabel: 'İzmir', date: '2026-12-06' };

describe('recent flight searches keep the party', () => {
  it('old entries and adult-only entries are unchanged', () => {
    expect(flightRecentParty(f)).toEqual({ adults: 1, childAges: [], infantAges: [] });
    expect(chipText('flight', f)).toBe('IST → ADB · 6 Ara');
    expect(chipText('flight', { ...f, adults: 2 })).toBe('IST → ADB · 6 Ara · 2 yolcu');
    expect(parseRecent(JSON.stringify({ flight: [f] })).flight).toEqual([f]);
    expect(flightRecentAgesField({ childAges: [], infantAges: [] })).toEqual({});
  });

  it('stores, parses and shows children and infants', () => {
    const fam: FlightRecent = { ...f, childAges: [8], infantAges: [1] };
    expect(parseRecent(JSON.stringify({ flight: [fam] })).flight).toEqual([fam]);
    expect(flightRecentParty(fam)).toEqual({ adults: 1, childAges: [8], infantAges: [1] });
    expect(flightRecentPartyText(fam)).toBe('1 yetişkin, 1 çocuk, 1 bebek');
    expect(chipText('flight', fam)).toBe('IST → ADB · 6 Ara · 1 yetişkin, 1 çocuk, 1 bebek');
    expect(chipLabel('flight', { ...fam, adults: 2, infantAges: [] })).toBe('Son arama: İstanbul - İzmir, 6 Aralık, 2 yetişkin, 1 çocuk');
  });

  it('drops an invalid mix and keeps the adults', () => {
    const bad = parseRecent(JSON.stringify({ flight: [{ ...f, adults: 2, childAges: [18], infantAges: [0] }, { ...f, to: 'AYT', infantAges: [0, 1] }] })).flight;
    expect(bad).toEqual([{ ...f, adults: 2 }, { ...f, to: 'AYT' }]);
  });

  it('D119 keeps old 2..11 and new 12..17 child ages', () => {
    const ok = parseRecent(JSON.stringify({ flight: [{ ...f, childAges: [8] }, { ...f, to: 'AYT', childAges: [14, 17] }] })).flight;
    expect(ok.map((x) => x.childAges)).toEqual([[8], [14, 17]]);
  });

  it('a different party is a different search', () => {
    expect(addRecent('flight', [f], { ...f, childAges: [5] })).toHaveLength(2);
    expect(addRecent('flight', [{ ...f, childAges: [5] }], { ...f, childAges: [5] })).toHaveLength(1);
  });
});

describe('trip context keeps the ages', () => {
  it('a hotel write keeps them and the flight prefill gives them back', () => {
    const t = mergeTrip(mergeTrip(null, { source: 'FLIGHT', adults: 2, childAges: [8], infantAges: [0], start: '2026-12-20' }, 1), { source: 'HOTEL', city: 'Bodrum' }, 2);
    expect(t.childAges).toEqual([8]);
    // D119: old 2..11 and new 12..17 values stay, 18 is dropped
    expect(mergeTrip(null, { source: 'FLIGHT', childAges: [15, 11] }, 1).childAges).toEqual([15, 11]);
    expect(mergeTrip(null, { source: 'FLIGHT', childAges: [18] }, 1).childAges).toBeUndefined();
    expect(flightPrefill(t, '2026-12-11', 9)).toMatchObject({ adults: 2, childAges: [8], infantAges: [0] });
  });

  it('tripFlightAges fits the leg adults', () => {
    expect(tripFlightAges(null, 2)).toEqual({});
    expect(tripFlightAges({}, 2)).toEqual({});
    expect(tripFlightAges({ childAges: [8, 4], infantAges: [1] }, 2)).toEqual({ childAges: [8, 4], infantAges: [1] });
    expect(tripFlightAges({ infantAges: [0, 1] }, 1)).toEqual({});
    expect(tripFlightAges({ childAges: [5, 6] }, 8)).toEqual({});
  });
});

describe('planner flight legs carry the party', () => {
  it('adult-only query and link stay as before', () => {
    expect(flightQuery('IST', 'AYT', '2026-12-05', 2)).toEqual({ from: 'IST', to: 'AYT', date: '2026-12-05', adults: 2 });
    expect(flightQuery('IST', 'AYT', '2026-12-05', 2, {})).toEqual({ from: 'IST', to: 'AYT', date: '2026-12-05', adults: 2 });
    expect(flightLegOfferHref('o1', { adults: 2 })).toBe('/flight/o1?adults=2');
  });

  it('ages go into the query and the offer link', () => {
    const q = flightQuery('IST', 'AYT', '2026-12-05', 2, { childAges: [8], infantAges: [0] });
    expect(q).toEqual({ from: 'IST', to: 'AYT', date: '2026-12-05', adults: 2, childAges: [8], infantAges: [0] });
    expect(flightLegOfferHref('o1', q)).toBe('/flight/o1?adults=2&childAges=8&infantAges=0');
    expect(flightLegOfferHref('o1', { adults: 1, childAges: [8, 4] })).toBe('/flight/o1?adults=1&childAges=8%2C4');
  });
});

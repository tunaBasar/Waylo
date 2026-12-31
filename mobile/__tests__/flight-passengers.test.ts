import { flightsApi } from '@/features/flights/api';
import {
  clampAdults, draftsFor, duplicatePassengerIndex, flightCartLabel, flightErrorText, flightPassengersRequest, offerGroupTotal,
  passengerForms, passengersValid, planFlightAdults, planFlightLimitNote, totalsText, tripPassengers, type PassengerDraft,
} from '@/features/flights/passengers';
import { busPartyHint, flightQuery, parseAdultsParam, parseBusParty } from '@/features/plan/plan';
import { buildBusReturn } from '@/features/returnState';

const mockGet = jest.fn();
jest.mock('@/api', () => {
  const actual = jest.requireActual('@/api/client') as typeof import('@/api/client');
  return { ...(jest.requireActual('@/api/types') as object), ApiError: actual.ApiError, api: { get: (...a: unknown[]) => mockGet(...a) } };
});

const offer = { totalAmount: 1650, currency: 'TRY' };
const draft = (over: Partial<PassengerDraft> = {}): PassengerDraft => ({ first: 'Ali', last: 'Veli', identity: { identityType: 'TCKN', identityNumber: '10000000146', nationality: '' }, ...over });

describe('passenger count', () => {
  it('clamps to 1..9 for numbers, strings and junk', () => {
    expect(clampAdults(0)).toBe(1);
    expect(clampAdults(1)).toBe(1);
    expect(clampAdults(5)).toBe(5);
    expect(clampAdults(9)).toBe(9);
    expect(clampAdults(10)).toBe(9);
    expect(clampAdults(2.7)).toBe(2);
    expect(clampAdults('3')).toBe(3);
    expect(clampAdults('12')).toBe(9);
    expect(clampAdults(['4', '5'])).toBe(4);
    expect(clampAdults('abc')).toBe(1);
    expect(clampAdults('-2')).toBe(1);
    expect(clampAdults(undefined)).toBe(1);
    expect(clampAdults(null)).toBe(1);
    expect(clampAdults(Number.NaN)).toBe(1);
  });
  it('planner caps the flight leg at 9 and only then shows the note', () => {
    expect(planFlightAdults(2)).toBe(2);
    expect(planFlightAdults(10)).toBe(9);
    expect(planFlightLimitNote(9)).toBeNull();
    expect(planFlightLimitNote(10)).toBe('U\u00e7ak aya\u011f\u0131 en fazla 9 yolcu i\u00e7in aran\u0131r.');
    expect(flightQuery('IST', 'AYT', '2026-12-05', 10)).toEqual({ from: 'IST', to: 'AYT', date: '2026-12-05', adults: 9 });
    expect(flightQuery('IST', 'AYT', '2026-12-05').adults).toBe(1);
  });
  it('bus hint reads the adults param', () => {
    expect(parseAdultsParam('3')).toBe(3);
    expect(parseAdultsParam(['2'])).toBe(2);
    expect(parseAdultsParam('0')).toBeNull();
    expect(parseAdultsParam('x')).toBeNull();
    expect(parseAdultsParam(undefined)).toBeNull();
    expect(busPartyHint(parseBusParty({ adults: '3' }))).toBe('Plan\u0131n\u0131zda 3 yeti\u015fkin var: 3 koltuk se\u00e7in.');
    expect(buildBusReturn({ from: 'A', to: 'B', date: '2026-12-01', adults: 2 })).toBe('/bus?from=A&to=B&date=2026-12-01&adults=2');
    expect(buildBusReturn({ from: 'A', to: 'B', date: '2026-12-01' })).toBe('/bus?from=A&to=B&date=2026-12-01');
  });
});

describe('totals and labels', () => {
  it('total text only for groups, from groupTotal or price x passengers', () => {
    expect(totalsText(offer, 1)).toBeNull();
    expect(totalsText({ ...offer, groupTotal: 3300 }, 2)).toMatch(/^2 yolcu: .*3\.300,00/);
    expect(totalsText(offer, 3)).toMatch(/^3 yolcu: .*4\.950,00/);
    expect(offerGroupTotal(offer, 2)).toBe(3300);
    expect(offerGroupTotal({ ...offer, groupTotal: 3000 }, 2)).toBe(3000);
  });
  it('cart label and trip count', () => {
    const o = { flightNumber: 'WD5335', departureAirport: 'IST', arrivalAirport: 'AYT' };
    expect(flightCartLabel(o, 1)).toBe('WD5335 IST \u2192 AYT');
    expect(flightCartLabel(o, 2)).toBe('WD5335 IST \u2192 AYT, 2 yolcu');
    expect(tripPassengers(undefined)).toBe(1);
    expect(tripPassengers({})).toBe(1);
    expect(tripPassengers({ passengers: 3 })).toBe(3);
  });
  it('error texts', () => {
    expect(flightErrorText('PASSENGER_COUNT_UNSUPPORTED')).toBe('En fazla 9 yolcu se\u00e7ilebilir.');
    expect(flightErrorText('DUPLICATE_IDENTITY')).toBe('Ayn\u0131 kimlik numaras\u0131 birden fazla yolcuda kullan\u0131lamaz.');
    expect(flightErrorText('DUPLICATE_SEAT')).toBe('Ayn\u0131 koltuk iki yolcuya se\u00e7ilemez.');
    expect(flightErrorText('NO_SEAT_AVAILABLE')).toBe('Bu kabinde yeterli bo\u015f koltuk kalmad\u0131.');
    expect(flightErrorText('OTHER')).toBeNull();
    expect(flightErrorText(null)).toBeNull();
  });
});

describe('passenger forms', () => {
  it('passenger 1 shows the account prefill until typed (even emptied), others start empty', () => {
    const drafts = draftsFor(3, []);
    const forms = passengerForms(drafts, { first: 'Ay\u015fe', last: 'Y\u0131lmaz' });
    expect(forms.map((p) => [p.firstName, p.lastName])).toEqual([['Ay\u015fe', 'Y\u0131lmaz'], ['', ''], ['', '']]);
    const typed = passengerForms([{ ...drafts[0], first: '', last: 'Kaya' }, ...drafts.slice(1)], { first: 'Ay\u015fe', last: 'Y\u0131lmaz' });
    expect(typed[0]).toMatchObject({ firstName: '', lastName: 'Kaya' });
  });
  it('drafts keep typed entries when the count changes', () => {
    const a = [draft()];
    expect(draftsFor(2, a)[0]).toBe(a[0]);
    expect(draftsFor(2, a)).toHaveLength(2);
    expect(draftsFor(1, [draft(), draft()])).toHaveLength(1);
  });
  it('validity needs names, valid identities and no duplicates', () => {
    const pre = { first: '', last: '' };
    const second = draft({ identity: { identityType: 'PASSPORT', identityNumber: 'u1234567', nationality: 'de' }, first: 'Ay\u015fe' });
    expect(passengersValid(passengerForms([draft(), second], pre))).toBe(true);
    expect(passengersValid(passengerForms([draft(), draft()], pre))).toBe(false);
    expect(duplicatePassengerIndex(passengerForms([draft(), draft()], pre))).toBe(1);
    expect(passengersValid(passengerForms([draft(), draft({ first: ' ' })], pre))).toBe(false);
    expect(passengersValid([])).toBe(false);
  });
  it('untouched passengers are not duplicates of each other', () => {
    const empty = draftsFor(3, []);
    expect(duplicatePassengerIndex(passengerForms(empty, { first: '', last: '' }))).toBe(-1);
  });
  it('request passengers: trimmed names, identity payload, nationality only for passports', () => {
    const second = draft({ first: ' Ay\u015fe ', identity: { identityType: 'PASSPORT', identityNumber: 'u 1234567', nationality: 'de' } });
    expect(flightPassengersRequest(passengerForms([draft(), second], { first: '', last: '' }))).toEqual([
      { firstName: 'Ali', lastName: 'Veli', identityType: 'TCKN', identityNumber: '10000000146' },
      { firstName: 'Ay\u015fe', lastName: 'Veli', identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: 'DE' },
    ]);
  });
});

describe('flights api adults', () => {
  beforeEach(() => mockGet.mockReset());
  it('sends adults on search, calendar and re-pricing, default 1, clamped', async () => {
    mockGet.mockResolvedValue([]);
    await flightsApi.search({ from: 'IST', to: 'AYT', date: '2026-12-05' });
    await flightsApi.search({ from: 'IST', to: 'AYT', date: '2026-12-05', adults: 3 });
    await flightsApi.calendar({ from: 'IST', to: 'AYT', start: '2026-12-02', adults: 20 });
    await flightsApi.offer('a/b', 2);
    await flightsApi.offer('c');
    const urls = mockGet.mock.calls.map((c) => String(c[0]));
    expect(urls[0]).toContain('adults=1');
    expect(urls[1]).toContain('adults=3');
    expect(urls[2]).toContain('adults=9');
    expect(urls[3]).toBe('/api/flight-offers/a%2Fb?adults=2');
    expect(urls[4]).toBe('/api/flight-offers/c?adults=1');
  });
});

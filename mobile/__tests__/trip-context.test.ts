import {
  BUS_NO_DATE_TEXT, BUS_NO_ROUTE_TEXT, busCityMatch, busEmptyDecision, busPrefill, carPrefill, clampCount, flightPrefill, hasPrefill,
  hotelPrefill, mergeTrip, nearestBusText, singleAirport, TRIP_CLEAR_LABEL, TRIP_HINT_TEXT, validDates, type Trip,
} from '@/features/trip/trip';

const TODAY = '2026-12-11';
const BJV = { code: 'BJV', title: 'Milas-Bodrum (BJV)' };
const IST = { code: 'IST', title: 'İstanbul Havalimanı (IST)' };
const hotelStay: Trip = { source: 'HOTEL', at: 1, city: 'Bodrum', start: '2026-12-18', end: '2026-12-21', adults: 2 };

describe('mergeTrip (contract 2)', () => {
  it('hotel stay writes city, dates and adults', () => {
    const t = mergeTrip(null, { source: 'HOTEL', city: 'Bodrum', start: '2026-12-18', end: '2026-12-21', adults: 2 }, 5);
    expect(t).toEqual({ source: 'HOTEL', at: 5, city: 'Bodrum', start: '2026-12-18', end: '2026-12-21', adults: 2 });
  });

  it('a car search keeps adults and origin', () => {
    const cur: Trip = { ...hotelStay, origin: { city: 'Ankara' } };
    const t = mergeTrip(cur, { source: 'CAR', city: 'Bodrum', start: '2026-12-18', end: '2026-12-20' }, 9);
    expect(t.adults).toBe(2);
    expect(t.origin).toEqual({ city: 'Ankara' });
    expect(t.end).toBe('2026-12-20');
    expect(t.source).toBe('CAR');
    expect(t.at).toBe(9);
  });

  it('a new city without an airport drops the stored airport; the same city keeps it (Turkish letters folded)', () => {
    const cur: Trip = { ...hotelStay, airport: BJV };
    expect(mergeTrip(cur, { source: 'BUS', city: 'İzmir' }, 2).airport).toBeUndefined();
    expect(mergeTrip(cur, { source: 'BUS', city: 'BODRUM' }, 2).airport).toEqual(BJV);
  });

  it('a flight search to a new airport without a city drops the stored city', () => {
    const t = mergeTrip(hotelStay, { source: 'FLIGHT', airport: IST, start: '2026-12-18', end: null }, 3);
    expect(t.city).toBeUndefined();
    expect(t.airport).toEqual(IST);
  });

  it('a one-way flight search removes end; a round trip sets it', () => {
    expect(mergeTrip(hotelStay, { source: 'FLIGHT', airport: BJV, city: 'Bodrum', start: '2026-12-18', end: null }, 3).end).toBeUndefined();
    expect(mergeTrip(hotelStay, { source: 'FLIGHT', airport: BJV, city: 'Bodrum', start: '2026-12-18', end: '2026-12-22' }, 3).end).toBe('2026-12-22');
  });

  it('flight origin: airport plus city, a later bus search with another city drops the origin airport', () => {
    const f = mergeTrip(null, { source: 'FLIGHT', origin: { airport: IST, city: 'İstanbul' }, airport: BJV, city: 'Bodrum', start: '2026-12-18', end: null, adults: 2 }, 1);
    expect(f.origin).toEqual({ airport: IST, city: 'İstanbul' });
    const b = mergeTrip(f, { source: 'BUS', origin: { city: 'Ankara' }, city: 'Bodrum', start: '2026-12-18' }, 2);
    expect(b.origin).toEqual({ city: 'Ankara' });
    expect(b.airport).toEqual(BJV);
  });

  it('ignores malformed dates and counts', () => {
    const t = mergeTrip(null, { source: 'HOTEL', city: '  ', start: '18.12.2026', adults: 0 }, 1);
    expect(t).toEqual({ source: 'HOTEL', at: 1 });
  });
});

describe('validity (contract 3)', () => {
  it('drops past dates and end <= start', () => {
    expect(validDates({ start: '2026-12-10', end: '2026-12-12' }, TODAY)).toEqual({ end: '2026-12-12' });
    expect(validDates({ start: '2026-12-18', end: '2026-12-18' }, TODAY)).toEqual({ start: '2026-12-18' });
    expect(validDates({ start: '2026-12-11', end: '2026-12-13' }, TODAY)).toEqual({ start: '2026-12-11', end: '2026-12-13' });
  });
  it('clamps counts', () => {
    expect(clampCount(12, 1, 9)).toBe(9);
    expect(clampCount(0, 1, 9)).toBe(1);
    expect(clampCount(undefined, 1, 9)).toBeUndefined();
  });
});

describe('per-form prefill (contract 3)', () => {
  it('hotels: dates and adults; no end means one night', () => {
    expect(hotelPrefill(hotelStay, TODAY, 4)).toEqual({ city: 'Bodrum', checkIn: '2026-12-18', checkOut: '2026-12-21', adults: 2 });
    expect(hotelPrefill({ ...hotelStay, end: undefined, adults: 7 }, TODAY, 4)).toEqual({ city: 'Bodrum', checkIn: '2026-12-18', checkOut: '2026-12-19', adults: 4 });
    expect(hotelPrefill(null, TODAY, 4)).toEqual({});
  });

  it('flights: a hotel stay gives the city to resolve, dates as round trip, adults clamped', () => {
    expect(flightPrefill(hotelStay, TODAY, 9)).toEqual({ toCity: 'Bodrum', date: '2026-12-18', returnDate: '2026-12-21', mode: 'round', adults: 2 });
    expect(flightPrefill({ ...hotelStay, adults: 12 }, TODAY, 9).adults).toBe(9);
  });

  it('flights: a known airport wins over the city, no end is one way, origin airport before origin city', () => {
    const t: Trip = { source: 'FLIGHT', at: 1, city: 'Bodrum', airport: BJV, origin: { city: 'İstanbul', airport: IST }, start: '2026-12-18' };
    expect(flightPrefill(t, TODAY, 9)).toEqual({ to: BJV, from: IST, date: '2026-12-18', mode: 'oneway' });
    expect(flightPrefill({ ...t, origin: { city: 'Ankara' } }, TODAY, 9).fromCity).toBe('Ankara');
  });

  it('flights: past dates leave the dates alone', () => {
    const p = flightPrefill({ ...hotelStay, start: '2026-12-01', end: '2026-12-03' }, TODAY, 9);
    expect(p.date).toBeUndefined();
    expect(p.mode).toBeUndefined();
  });

  it('exactly one airport is used, several or none leave the field empty', () => {
    expect(singleAirport(['BJV'])).toBe('BJV');
    expect(singleAirport(['SAW', 'IST'])).toBeNull();
    expect(singleAirport([])).toBeNull();
    expect(singleAirport(null)).toBeNull();
  });

  it('bus: cities and the date; terminal match is case and Turkish-letter insensitive', () => {
    expect(busPrefill({ ...hotelStay, origin: { city: 'Ankara' } }, TODAY)).toEqual({ toCity: 'Bodrum', fromCity: 'Ankara', date: '2026-12-18' });
    const terminals = [{ city: 'İzmir' }, { city: 'Bodrum' }];
    expect(busCityMatch(terminals, 'izmir')).toBe('İzmir');
    expect(busCityMatch(terminals, 'BODRUM')).toBe('Bodrum');
    expect(busCityMatch(terminals, 'Datça')).toBeNull();
    expect(busCityMatch(terminals, undefined)).toBeNull();
  });

  it('cars: branch city, pick-up 12:00 on start and return 10:00 on end', () => {
    const now = new Date(2026, 11, 11, 15, 0);
    const p = carPrefill(hotelStay, now, TODAY, [{ city: 'Bodrum' }, { city: 'Antalya' }], 2 * 3600 * 1000);
    expect(p.city).toBe('Bodrum');
    expect(p.pickupAt).toEqual(new Date(2026, 11, 18, 12, 0));
    expect(p.returnAt).toEqual(new Date(2026, 11, 21, 10, 0));
  });

  it('cars: no end is one day, a city without branches is left out, a too-early pick-up drops the times', () => {
    const now = new Date(2026, 11, 11, 11, 0);
    const p = carPrefill({ ...hotelStay, end: undefined }, now, TODAY, [{ city: 'Antalya' }], 2 * 3600 * 1000);
    expect(p.city).toBeUndefined();
    expect(p.returnAt).toEqual(new Date(2026, 11, 19, 12, 0));
    const soon = carPrefill({ ...hotelStay, start: '2026-12-11' }, now, TODAY, [], 2 * 3600 * 1000);
    expect(soon.pickupAt).toBeUndefined();
  });

  it('hasPrefill', () => {
    expect(hasPrefill({})).toBe(false);
    expect(hasPrefill({ city: undefined })).toBe(false);
    expect(hasPrefill({ city: 'Bodrum' })).toBe(true);
  });

  it('copy', () => {
    expect(TRIP_HINT_TEXT).toBe('Son aramanızdaki bilgilerle dolduruldu.');
    expect(TRIP_CLEAR_LABEL).toBe('Doldurulan bilgileri temizle');
  });
});

describe('bus empty decision (contract 5)', () => {
  const day = (date: string, minPrice: number | null) => ({ date, minPrice });

  it('no priced day at all: missing route', () => {
    expect(busEmptyDecision([day('2026-12-18', null), day('2026-12-19', null)], '2026-12-18')).toEqual({ kind: 'ROUTE' });
    expect(BUS_NO_ROUTE_TEXT).toBe('Bu güzergahta otobüs seferi bulunmuyor. Uçak ya da araç kiralama seçeneklerine bakın.');
  });

  it('other days priced: missing date with the nearest priced day (ties go to the earlier day)', () => {
    const days = [day('2026-12-16', 500), day('2026-12-17', null), day('2026-12-18', null), day('2026-12-19', null), day('2026-12-20', 400)];
    expect(busEmptyDecision(days, '2026-12-18')).toEqual({ kind: 'DATE', nearest: '2026-12-16' });
    expect(busEmptyDecision([day('2026-12-18', null), day('2026-12-19', 300)], '2026-12-18')).toEqual({ kind: 'DATE', nearest: '2026-12-19' });
    expect(BUS_NO_DATE_TEXT).toBe('Bu tarihte otobüs yok.');
  });

  it('strip not loaded or empty: unknown', () => {
    expect(busEmptyDecision(null, '2026-12-18')).toEqual({ kind: 'UNKNOWN' });
    expect(busEmptyDecision([], '2026-12-18')).toEqual({ kind: 'UNKNOWN' });
  });

  it('nearest day text', () => {
    expect(nearestBusText('2026-12-19')).toBe('En yakın sefer: 19 Aralık Cumartesi');
    expect(nearestBusText('2026-12-18')).toBe('En yakın sefer: 18 Aralık Cuma');
  });
});

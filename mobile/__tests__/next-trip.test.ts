import { nextTrip, tripCountdown, tripDateLine, tripTitle, NEXT_TRIP_TITLE, type NextTripItem } from '@/features/orders/nextTrip';

// Monday 14 Dec 2026, 13:00 in Istanbul
const NOW = new Date('2026-12-14T10:00:00Z');

const flight = (id: string, departureAt: string, extra: object = {}) => ({
  id, vertical: 'FLIGHT', description: 'WD2012 IST-AYT, 18.12.2026 06:30',
  flight: { flightNumber: 'WD2012', departureAt, arrivalAt: departureAt.replace('T03:30', 'T04:45') }, ...extra,
});
const hotel = (id: string, checkIn: string, checkOut: string, extra: object = {}) => ({
  id, vertical: 'HOTEL', description: `Deniz Otel · Standart oda · ${checkIn}-${checkOut}, 2 gece, 1 oda`, checkIn, checkOut, ...extra,
});
const bus = (id: string, pickupAt: string, returnAt: string | null = null) => ({
  id, vertical: 'BUS', description: 'İstanbul - Ankara', pickupAt, returnAt,
});
const order = (id: string, items: NextTripItem[], status = 'CONFIRMED', extra: object = {}) => ({ id, status, items, ...extra });

describe('nextTrip', () => {
  test('null without orders or without a confirmed future item', () => {
    expect(nextTrip([], NOW)).toBeNull();
    expect(nextTrip(null, NOW)).toBeNull();
    expect(nextTrip([order('p', [flight('f', '2026-12-18T03:30:00Z')], 'PENDING')], NOW)).toBeNull();
    expect(nextTrip([order('x', [flight('f', '2026-12-18T03:30:00Z')], 'CANCELLED')], NOW)).toBeNull();
  });

  test('the soonest item among confirmed orders wins', () => {
    const t = nextTrip([
      order('a', [flight('f', '2026-12-18T03:30:00Z')]),
      order('b', [bus('b1', '2026-12-15T22:00:00', '2026-12-16T05:30:00')]),
    ], NOW);
    expect(t?.order.id).toBe('b');
    expect(t?.item.id).toBe('b1');
    expect(t?.vertical).toBe('BUS');
  });

  test('cancelled items never count, the rest of the order still does', () => {
    const t = nextTrip([order('a', [
      { ...bus('b1', '2026-12-15T22:00:00'), cancelOutcome: 'REFUND' },
      flight('f', '2026-12-18T03:30:00Z'),
    ])], NOW);
    expect(t?.item.id).toBe('f');
  });

  test('ended items are skipped, an ongoing stay counts until its check-out day is over', () => {
    expect(nextTrip([order('a', [hotel('h', '2026-12-10', '2026-12-13')])], NOW)).toBeNull();
    const t = nextTrip([order('a', [hotel('h', '2026-12-12', '2026-12-14'), flight('f', '2026-12-18T03:30:00Z')])], NOW);
    expect(t?.item.id).toBe('h');
    expect(tripCountdown(t!, NOW)).toBe('Devam ediyor');
  });

  test('shared orders count too', () => {
    const t = nextTrip([order('s', [flight('f', '2026-12-18T03:30:00Z')], 'CONFIRMED', { shared: true })], NOW);
    expect(t?.order.id).toBe('s');
  });

  test('items without a start are ignored', () => {
    expect(nextTrip([order('a', [{ id: 'h', vertical: 'HOTEL', description: 'Otel' }])], NOW)).toBeNull();
  });
});

describe('tripCountdown', () => {
  const at = (orders: ReturnType<typeof order>[], now = NOW) => tripCountdown(nextTrip(orders, now)!, now);
  test('Bugün, Yarın and N gün sonra by Istanbul calendar days', () => {
    expect(at([order('a', [bus('b', '2026-12-14T20:00:00')])])).toBe('Bugün');
    expect(at([order('a', [bus('b', '2026-12-15T08:00:00')])])).toBe('Yarın');
    expect(at([order('a', [flight('f', '2026-12-18T03:30:00Z')])])).toBe('4 gün sonra');
  });
  test('00:30 Istanbul next day is Yarın even when UTC is still the same day', () => {
    const late = new Date('2026-12-14T20:30:00Z'); // 23:30 Istanbul
    expect(at([order('a', [flight('f', '2026-12-14T21:30:00Z')])], late)).toBe('Yarın');
  });
  test('hotel starts on its check-in day', () => {
    expect(at([order('a', [hotel('h', '2026-12-14', '2026-12-16')])])).toBe('Bugün');
    expect(at([order('a', [hotel('h', '2026-12-20', '2026-12-22')])])).toBe('6 gün sonra');
  });
  test('a car rental in progress reads Devam ediyor', () => {
    const car = { id: 'c', vertical: 'CAR', description: 'Fiat Egea', pickupAt: '2026-12-13T10:00:00', returnAt: '2026-12-16T10:00:00' };
    expect(at([order('a', [car])])).toBe('Devam ediyor');
  });
});

describe('texts', () => {
  test('title', () => {
    expect(NEXT_TRIP_TITLE).toBe('Yaklaşan yolculuğunuz');
    expect(tripTitle(flight('f', '2026-12-18T03:30:00Z', {
      flight: { flightNumber: 'WD2012', departureAt: '2026-12-18T03:30:00Z',
        segments: [{ departureAirport: 'IST', arrivalAirport: 'ESB' }, { departureAirport: 'ESB', arrivalAirport: 'AYT' }] },
    }))).toBe('IST → AYT · WD2012');
    expect(tripTitle(flight('f', '2026-12-18T03:30:00Z'))).toBe('WD2012 IST-AYT, 18.12.2026 06:30');
    expect(tripTitle(hotel('h', '2026-12-20', '2026-12-22'))).toBe('Deniz Otel');
    expect(tripTitle({ id: 'h', vertical: 'HOTEL', description: '20.12.2026-22.12.2026, 2 gece, 1 oda' })).toBe('20.12.2026-22.12.2026, 2 gece, 1 oda');
    expect(tripTitle(bus('b', '2026-12-15T22:00:00'))).toBe('İstanbul - Ankara');
  });

  test('date line with weekday and Istanbul time', () => {
    const f = nextTrip([order('a', [flight('f', '2026-12-18T03:30:00Z')])], NOW)!;
    expect(tripDateLine(f)).toBe('18 Aralık Cuma, 06:30');
    const b = nextTrip([order('a', [bus('b', '2026-12-15T22:00:00')])], NOW)!;
    expect(tripDateLine(b)).toBe('15 Aralık Salı, 22:00');
  });

  test('hotel date line with nights, across months too', () => {
    expect(tripDateLine(nextTrip([order('a', [hotel('h', '2026-12-20', '2026-12-22')])], NOW)!)).toBe('20-22 Aralık, 2 gece');
    expect(tripDateLine(nextTrip([order('a', [hotel('h', '2026-12-30', '2027-01-02')])], NOW)!)).toBe('30 Aralık-2 Ocak, 3 gece');
  });
});

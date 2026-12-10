import type { CartItem } from '@/api';
import { buildTimeline, dateRangeText, summaryLine, hasTripPlan } from '@/features/plan/timeline';

const hotel: CartItem = {
  id: 'h', vertical: 'HOTEL', label: 'Kaleiçi Pansiyon · Standart Oda', detail: '20.12.2026 - 22.12.2026 · 2 gece',
  stay: { checkIn: '2026-12-20', checkOut: '2026-12-22' }, amount: 6000, currency: 'TRY', request: { quoteId: 'q' },
};
const out: CartItem = {
  id: 'f1', vertical: 'FLIGHT', label: 'PC2036 IST → AYT, 2 yolcu', amount: 3000, currency: 'TRY', request: {},
  trip: { flightNumber: 'PC2036', departureDate: '2026-12-20', passengers: 2 },
  when: { departAt: '2026-12-20T08:45', arriveAt: '2026-12-20T10:05', from: 'IST', to: 'AYT' },
};
const back: CartItem = {
  id: 'f2', vertical: 'FLIGHT', label: 'PC2037 AYT → IST, 2 yolcu', amount: 2500, currency: 'TRY', request: {},
  trip: { flightNumber: 'PC2037', departureDate: '2026-12-22', passengers: 2 },
  when: { departAt: '2026-12-22T18:20', arriveAt: '2026-12-22T19:35', from: 'AYT', to: 'IST' },
};
const car: CartItem = {
  id: 'c', vertical: 'CAR', label: 'Fiat Egea veya benzeri', detail: '20.12.2026 11:00 - 22.12.2026 16:00, Antalya Havalimanı',
  amount: 980, currency: 'TRY', request: { pickupAt: '2026-12-20T11:00', returnAt: '2026-12-22T16:00' },
};

test('hotel only: check-in/out with default times, middle day is free', () => {
  const t = buildTimeline([hotel]);
  expect(t.days.map((d) => d.date)).toEqual(['2026-12-20', '2026-12-21', '2026-12-22']);
  expect(t.days[0].rows[0]).toMatchObject({ kind: 'CHECK_IN', time: '14:00', defaultTime: true, subtitle: 'Kaleiçi Pansiyon' });
  expect(t.days[1].free).toBe(true);
  expect(t.days[2].rows[0]).toMatchObject({ kind: 'CHECK_OUT', time: '12:00', defaultTime: true });
  expect(t.nights).toBe(2);
  expect(t.days[0].label).toBe('Pazar, 20 Aralık');
  expect(t.total).toEqual({ amount: 6000, currency: 'TRY' });
});

test('hotel own times are used and not marked default', () => {
  const t = buildTimeline([hotel], { hotelTimes: { checkIn: '15:00', checkOut: '11:00' } });
  expect(t.days[0].rows[0]).toMatchObject({ time: '15:00', defaultTime: false });
  expect(t.days[2].rows[0]).toMatchObject({ time: '11:00', defaultTime: false });
});

test('hotel + outbound/return flight + car: sorted by time, party size, summary, total', () => {
  const t = buildTimeline([car, back, hotel, out]);
  expect(t.days[0].rows.map((r) => r.kind)).toEqual(['FLIGHT', 'CAR_PICKUP', 'CHECK_IN']);
  expect(t.days[0].rows[0]).toMatchObject({ title: 'Uçuş IST → AYT', subtitle: 'PC2036 · 1 sa 20 dk', time: '08:45' });
  expect(t.days[0].rows[1]).toMatchObject({ subtitle: 'Fiat Egea veya benzeri · Antalya Havalimanı', time: '11:00' });
  expect(t.days[2].rows.map((r) => r.kind)).toEqual(['CHECK_OUT', 'CAR_RETURN', 'FLIGHT']);
  expect(t.partySize).toBe(2);
  expect(summaryLine(t)).toBe('20-22 Aralık · 2 kişi · 3 gün');
  expect(t.total).toEqual({ amount: 12480, currency: 'TRY' });
  expect(t.budget).toHaveLength(4);
  expect(t.days[2].rows[1].title).toBe('Araç teslim');
  expect(t.days[0].rows[1].title).toBe('Araç alış');
  expect(t.serviceFee).toBe(0);
  // Service fee as in the cart: per passenger-leg (one leg per flight item without flightPassengers).
  const withFee = buildTimeline([car, back, hotel, out], { feePerPassenger: 49 });
  expect(withFee.serviceFee).toBe(98);
  expect(withFee.total).toEqual({ amount: 12578, currency: 'TRY' });
  expect(hasTripPlan([hotel, car])).toBe(true);
  expect(hasTripPlan([hotel])).toBe(false);
});

test('old flight without when: placed on its trip date without a time, or undated', () => {
  const old: CartItem = { ...out, when: undefined };
  const t = buildTimeline([hotel, old]);
  expect(t.days[0].rows.find((r) => r.kind === 'FLIGHT')).toMatchObject({ time: null });
  const bare: CartItem = { id: 'x', vertical: 'FLIGHT', label: 'TK1 IST → ESB', amount: null, currency: null, request: {} };
  const t2 = buildTimeline([hotel, bare]);
  expect(t2.undated).toHaveLength(1);
  expect(t2.total).toBeNull();
});

test('bus leg with company and duration', () => {
  const bus: CartItem = {
    id: 'b', vertical: 'BUS', label: 'Kamil Koç · İstanbul - Antalya', amount: 900, currency: 'TRY', request: {},
    when: { departAt: '2026-12-19T22:00', arriveAt: '2026-12-20T07:30', from: 'İstanbul', to: 'Antalya' },
  };
  const t = buildTimeline([hotel, bus]);
  expect(t.days[0].date).toBe('2026-12-19');
  expect(t.days[0].rows[0]).toMatchObject({ kind: 'BUS', title: 'Otobüs İstanbul → Antalya', subtitle: 'Kamil Koç · 9 sa 30 dk', time: '22:00' });
  expect(t.dayCount).toBe(4);
});

test('empty cart: no days, empty summary', () => {
  const t = buildTimeline([]);
  expect(t.days).toEqual([]);
  expect(t.dateRange).toBeNull();
  expect(summaryLine(t)).toBe('');
  expect(dateRangeText('2026-12-30', '2027-01-02')).toBe('30 Aralık 2026 - 2 Ocak 2027');
  expect(dateRangeText('2026-11-29', '2026-12-02')).toBe('29 Kasım - 2 Aralık');
});

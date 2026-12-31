import {
  airportByCode, airportDecision, airportsForCity, busCityFor, carInCart, carTimes, compactPrice, dayCellLabel, ddMM, flightInCart, hotelInCart, isDayTappable,
  budgetMaxPrice, budgetSubtitle, emptyText, EMPTY_BUDGET_TEXT, EMPTY_TEXT, PLAN_BUDGETS, monthGrid, nightsBetween, planWindow, windowEnd, planProgress, rangeError, RANGE_UNAVAILABLE_TEXT, shiftDate, tapDay,
} from '@/features/plan/plan';
import type { CalendarDay, CartItem } from '@/api';

jest.mock('@/api', () => ({ api: { get: jest.fn() } }));

const d = (date: string, available = true, amount: number | null = 1250): CalendarDay =>
  ({ date, available, price: available && amount != null ? { amount, currency: 'TRY' } : null });
const days = [d('2026-12-10'), d('2026-12-11'), d('2026-12-12', false), d('2026-12-13'), d('2026-12-14')];

describe('compactPrice', () => {
  it('rounds and groups with dots', () => {
    expect(compactPrice(1250)).toBe('1.250');
    expect(compactPrice(999.6)).toBe('1.000');
    expect(compactPrice(85)).toBe('85');
    expect(compactPrice(1234567.4)).toBe('1.234.567');
  });
});

describe('day cell label', () => {
  it('price or dolu', () => {
    expect(dayCellLabel(d('2026-12-12'))).toBe('12 Aralık, 1.250 TL');
    expect(dayCellLabel(d('2026-12-12', false))).toBe('12 Aralık, dolu');
    expect(dayCellLabel({ date: '2026-01-05', available: true, price: { amount: 100, currency: 'EUR' } })).toBe('5 Ocak, 100 EUR');
  });
  it('ddMM', () => expect(ddMM('2026-03-07')).toBe('07.03'));
});

describe('range validation', () => {
  it('every night must be available, the check-out day may be full', () => {
    expect(rangeError(days, '2026-12-10', '2026-12-12')).toBeNull();
    expect(rangeError(days, '2026-12-11', '2026-12-13')).toBe(RANGE_UNAVAILABLE_TEXT);
    expect(rangeError(days, '2026-12-13', '2026-12-16')).toBe(RANGE_UNAVAILABLE_TEXT); // night 15 outside the calendar
    expect(rangeError(days, '2026-12-13', '2026-12-13')).not.toBeNull();
  });
  it('nights across a month end', () => expect(nightsBetween('2026-12-30', '2027-01-02')).toBe(3));
});

describe('tapDay', () => {
  const empty = { checkIn: null, checkOut: null };
  it('first tap check-in, later tap check-out', () => {
    const a = tapDay(empty, d('2026-12-10'), days);
    expect(a).toEqual({ range: { checkIn: '2026-12-10', checkOut: null }, error: null });
    expect(tapDay(a.range, d('2026-12-12', false), days)).toEqual({ range: { checkIn: '2026-12-10', checkOut: '2026-12-12' }, error: null });
  });
  it('range over a full night keeps the check-in and reports the error', () => {
    const r = tapDay({ checkIn: '2026-12-11', checkOut: null }, d('2026-12-14'), days);
    expect(r.range).toEqual({ checkIn: '2026-12-11', checkOut: null });
    expect(r.error).toBe(RANGE_UNAVAILABLE_TEXT);
  });
  it('same or earlier day restarts, a full range restarts', () => {
    expect(tapDay({ checkIn: '2026-12-11', checkOut: null }, d('2026-12-10'), days).range).toEqual({ checkIn: '2026-12-10', checkOut: null });
    expect(tapDay({ checkIn: '2026-12-10', checkOut: '2026-12-11' }, d('2026-12-13'), days).range).toEqual({ checkIn: '2026-12-13', checkOut: null });
  });
  it('a full day is never a check-in', () => {
    expect(tapDay(empty, d('2026-12-12', false), days).range).toEqual(empty);
  });
  it('tappable: available days, or later full days while picking the check-out', () => {
    expect(isDayTappable(d('2026-12-12', false), empty)).toBe(false);
    expect(isDayTappable(d('2026-12-12', false), { checkIn: '2026-12-11', checkOut: null })).toBe(true);
    expect(isDayTappable(d('2026-12-12', false), { checkIn: '2026-12-13', checkOut: null })).toBe(false);
  });
});

describe('monthGrid', () => {
  it('pads to Monday and splits months', () => {
    const g = monthGrid([d('2026-11-30'), d('2026-12-01')]);
    expect(g.map((m) => m.title)).toEqual(['Kasım 2026', 'Aralık 2026']);
    expect(g[0].cells[0]?.date).toBe('2026-11-30'); // a Monday: no blank
    expect(g[1].cells[0]).toBeNull(); // 01.12.2026 is a Tuesday: 1 blank
    expect(g[1].cells[1]?.date).toBe('2026-12-01');
  });
});

describe('city picks', () => {
  const airports = [
    { iataCode: 'IST', name: 'İstanbul Havalimanı', city: 'İstanbul' },
    { iataCode: 'SAW', name: 'Sabiha Gökçen', city: 'ISTANBUL' },
    { iataCode: 'ESB', name: 'Esenboğa', city: 'Ankara' },
  ];
  it('airports whose folded city equals the hotel city', () => {
    expect(airportsForCity(airports, 'istanbul').map((a) => a.iataCode)).toEqual(['IST', 'SAW']);
    expect(airportsForCity(airports, 'Ankara').map((a) => a.iataCode)).toEqual(['ESB']);
    expect(airportsForCity(airports, 'Ankaralı')).toEqual([]);
    expect(airportsForCity(airports, ' ')).toEqual([]);
  });
  it('bus terminal city of the hotel city', () => {
    expect(busCityFor([{ city: 'İzmir' }, { city: 'Ankara' }], 'IZMIR')).toBe('İzmir');
    expect(busCityFor([{ city: 'Ankara' }], 'Muğla')).toBeNull();
  });
});

describe('query builders', () => {
  it('car times: check-in and check-out day 12:00, whole 24-hour days (PERSONA-FIXES 8.8)', () => {
    const t = carTimes({ checkIn: '2026-12-10', checkOut: '2026-12-13' });
    expect(t?.pickupAt).toEqual(new Date(2026, 11, 10, 12, 0));
    expect(t?.returnAt).toEqual(new Date(2026, 11, 13, 12, 0));
    expect(carTimes({ checkIn: 'x', checkOut: '2026-12-13' })).toBeNull();
  });
  it('shiftDate never goes before today', () => {
    const today = new Date('2026-12-10T09:00:00Z');
    expect(shiftDate('2026-12-10', 1, today)).toBe('2026-12-11');
    expect(shiftDate('2026-12-11', -1, today)).toBe('2026-12-10');
    expect(shiftDate('2026-12-10', -1, today)).toBeNull();
  });
  it('shiftDate follows the Istanbul day turnover at 21:00Z', () => {
    expect(shiftDate('2026-11-29', -1, new Date('2026-11-28T20:59:00Z'))).toBe('2026-11-28');
    expect(shiftDate('2026-11-29', -1, new Date('2026-11-28T21:00:00Z'))).toBeNull();
  });
});

describe('cart progress', () => {
  const stay = { checkIn: '2026-12-10', checkOut: '2026-12-13' };
  const item = (vertical: CartItem['vertical'], label: string, request: Record<string, unknown>): CartItem =>
    ({ id: label, vertical, label, amount: 1, currency: 'TRY', request });
  const items = [
    item('HOTEL', 'Deluxe · BB · 2026-12-10 - 2026-12-13', { quoteId: 'q1' }),
    item('FLIGHT', 'TK1 A B', { offerId: 'f1' }),
    item('CAR', 'Egea', { pickupAt: '2026-12-10T12:00:00', returnAt: '2026-12-13T10:00:00' }),
  ];
  it('derives done steps from the cart', () => {
    expect(hotelInCart(items, stay)).toBe(true);
    expect(hotelInCart(items, { checkIn: '2026-12-10', checkOut: '2026-12-12' })).toBe(false);
    expect(flightInCart(items, 'f1')).toBe(true);
    expect(flightInCart(items, 'f2')).toBe(false);
    expect(carInCart(items, stay)).toBe(true);
    expect(planProgress(items, stay, ['f1', 'f2'])).toEqual({ hotel: true, flights: 1, car: true });
    expect(planProgress([], null)).toEqual({ hotel: false, flights: 0, car: false });
  });
});

describe('planWindow', () => {
  const now = new Date('2026-11-29T21:30:00Z'); // 00:30 on 30.11 in Istanbul
  it('uses the Istanbul day', () => {
    expect(planWindow('NOW', now)).toEqual({ from: '2026-11-30', days: 30 });
  });
  it('offsets by 30 and 60 days', () => {
    expect(planWindow('MONTH1', now)).toEqual({ from: '2026-12-30', days: 30 });
    expect(planWindow('MONTH2', now)).toEqual({ from: '2027-01-29', days: 30 });
  });
  it('windowEnd is the last day', () => expect(windowEnd({ from: '2026-12-30', days: 30 })).toBe('2027-01-28'));
});

describe('nearest airports decision', () => {
  const ap = (iataCode: string, city: string) => ({ iataCode, name: iataCode, city });
  const adb = ap('ADB', 'İzmir');
  const bjv = ap('BJV', 'Muğla');
  const aydin = [ap('AYT', 'Antalya'), ap('ADB', 'İzmir')];

  it('city hit wins and has no note', () => {
    expect(airportDecision('Bodrum', [bjv], [adb], 'Muğla', [])).toEqual({ list: [bjv], note: null });
  });
  it('nearest list keeps the given order and shows the note', () => {
    const r = airportDecision('Kuşadası', [], [adb, bjv], 'Aydın', []);
    expect(r.list.map((a) => a.iataCode)).toEqual(['ADB', 'BJV']);
    expect(r.note).toBe('Kuşadası için en yakın havalimanları gösteriliyor.');
  });
  it('province list when there is no nearest list', () => {
    expect(airportDecision('Kaş', [], [], 'Antalya', [aydin[0]])).toEqual({ list: [aydin[0]], note: 'Kaş için Antalya havalimanları gösteriliyor.' });
  });
  it('nothing found', () => {
    expect(airportDecision('Abant', [], [], 'Bolu', [])).toEqual({ list: [], note: null });
    expect(airportDecision('Atlantis', [], [], null, [])).toEqual({ list: [], note: null });
  });
  it('airportByCode picks the exact code from a search result', () => {
    expect(airportByCode(aydin, 'adb')).toBe(aydin[1]);
    expect(airportByCode(aydin, 'BJV')).toBeNull();
  });
});

describe('budget choice', () => {
  it('has four options, default no limit', () => {
    expect(PLAN_BUDGETS.map((b) => b.label)).toEqual(['Fark etmez', "1.500 TL'ye kadar", "3.000 TL'ye kadar", "5.000 TL'ye kadar"]);
    expect(budgetMaxPrice('ANY')).toBeNull();
    expect(budgetMaxPrice('B3000')).toBe(3000);
  });
  it('subtitle and empty state', () => {
    expect(budgetSubtitle(3000)).toBe(' · en fazla 3.000 TL/gece');
    expect(budgetSubtitle(null)).toBe('');
    expect(emptyText(1500)).toBe(EMPTY_BUDGET_TEXT);
    expect(emptyText(null)).toBe(EMPTY_TEXT);
  });
});

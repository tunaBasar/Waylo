/** Trip planner pure helpers (unit tested). No personal data, no I/O. */
import type { AirportSuggestion, CalendarDay, CartItem } from '@/api';
import { addDays, isoDate, istanbulToday, istanbulTodayIso, parseIsoDate } from '@/features/dates';
import { fold } from '@/features/places/fold';
import { planFlightAdults } from '@/features/flights/passengers';

export const PLAN_DISCOVER_DAYS = 30;
export const PLAN_CALENDAR_DAYS = 60;
export type PlanWindowChoice = 'NOW' | 'MONTH1' | 'MONTH2';
export const PLAN_WINDOWS: { key: PlanWindowChoice; label: string; offsetDays: number }[] = [
  { key: 'NOW', label: 'Önümüzdeki 30 gün', offsetDays: 0 },
  { key: 'MONTH1', label: '1-2 ay sonra', offsetDays: 30 },
  { key: 'MONTH2', label: '2-3 ay sonra', offsetDays: 60 },
];
export interface PlanWindow { from: string; days: number }

/** Discover window of a choice: starts today (Istanbul, UTC+3, no DST) + offset, always 30 days long. */
export function planWindow(choice: PlanWindowChoice, today: Date = new Date()): PlanWindow {
  const offset = PLAN_WINDOWS.find((w) => w.key === choice)?.offsetDays ?? 0;
  const from = addDays(istanbulToday(today), offset);
  return { from: isoDate(from), days: PLAN_DISCOVER_DAYS };
}

/** Last night of a window as ISO date (from + days - 1), for the "dd.MM - dd.MM" subtitle. */
export function windowEnd(w: PlanWindow): string {
  const d = parseIsoDate(w.from);
  return d ? isoDate(addDays(d, w.days - 1)) : w.from;
}

export type PlanBudgetChoice = 'ANY' | 'B1500' | 'B3000' | 'B5000';
export const PLAN_BUDGETS: { key: PlanBudgetChoice; label: string; maxPrice: number | null }[] = [
  { key: 'ANY', label: 'Fark etmez', maxPrice: null },
  { key: 'B1500', label: "1.500 TL'ye kadar", maxPrice: 1500 },
  { key: 'B3000', label: "3.000 TL'ye kadar", maxPrice: 3000 },
  { key: 'B5000', label: "5.000 TL'ye kadar", maxPrice: 5000 },
];
/** Nightly budget cap of a choice, null (no filter) for "Fark etmez". */
export const budgetMaxPrice = (choice: PlanBudgetChoice): number | null => PLAN_BUDGETS.find((b) => b.key === choice)?.maxPrice ?? null;
/** " · en fazla 3.000 TL/gece" for the results subtitle, empty without a budget. */
export const budgetSubtitle = (maxPrice: number | null | undefined): string => (maxPrice ? ` · en fazla ${compactPrice(maxPrice)} TL/gece` : '');
export const EMPTY_TEXT = 'Seçtiğiniz dönemde bu şehirde boş oda bulunamadı.';
export const EMPTY_BUDGET_TEXT = 'Bu bütçeyle seçtiğiniz dönemde boş oda bulunamadı.';
export const emptyText = (maxPrice: number | null | undefined): string => (maxPrice ? EMPTY_BUDGET_TEXT : EMPTY_TEXT);

export const PLAN_PAGE_SIZE = 10;
export const PLAN_MIN_ADULTS = 1;
export const PLAN_MAX_ADULTS = 10;
export const RANGE_UNAVAILABLE_TEXT = 'Seçtiğiniz aralıkta müsait olmayan gece var.';

const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const p2 = (n: number) => String(n).padStart(2, '0');

/** "1.250" (rounded, dot thousands separator, no currency). */
export function compactPrice(amount: number): string {
  const n = Math.round(amount);
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return n < 0 ? `-${digits}` : digits;
}

export const currencyText = (c: string) => (c === 'TRY' ? 'TL' : c);

/** "12 Aralık" for an ISO date, the raw text when malformed. */
export function dayMonthText(iso: string): string {
  const d = parseIsoDate(iso);
  return d ? `${d.getDate()} ${MONTHS_TR[d.getMonth()]}` : iso;
}

export const monthTitle = (year: number, month: number) => `${MONTHS_TR[month]} ${year}`;

/** "dd.MM" for an ISO date. */
export function ddMM(iso: string): string {
  const d = parseIsoDate(iso);
  return d ? `${p2(d.getDate())}.${p2(d.getMonth() + 1)}` : iso;
}

/** Screen reader text of a calendar cell: "12 Aralık, 1.250 TL" or "12 Aralık, dolu". */
export function dayCellLabel(day: CalendarDay): string {
  const base = dayMonthText(day.date);
  if (!day.available) return `${base}, dolu`;
  return day.price ? `${base}, ${compactPrice(day.price.amount)} ${currencyText(day.price.currency)}` : base;
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  const a = parseIsoDate(checkIn);
  const b = parseIsoDate(checkOut);
  if (!a || !b) return 0;
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);
}

/** Null when every night of [checkIn, checkOut) is an available calendar day, else the field error. */
export function rangeError(days: CalendarDay[], checkIn: string, checkOut: string): string | null {
  const start = parseIsoDate(checkIn);
  const n = nightsBetween(checkIn, checkOut);
  if (!start || n < 1) return 'Çıkış tarihi giriş tarihinden sonra olmalı.';
  const byDate = new Map(days.map((d) => [d.date, d]));
  for (let i = 0; i < n; i++) {
    if (!byDate.get(isoDate(addDays(start, i)))?.available) return RANGE_UNAVAILABLE_TEXT;
  }
  return null;
}

export interface StayRange { checkIn: string | null; checkOut: string | null }

/** A cell can be tapped when it is an available night, or a later day while a check-out is being picked. */
export function isDayTappable(day: CalendarDay, range: StayRange): boolean {
  if (day.available) return true;
  return !!range.checkIn && !range.checkOut && day.date > range.checkIn;
}

/** First tap = check-in, second (later) tap = check-out. A tap on the same/earlier day or after a full range restarts. */
export function tapDay(range: StayRange, day: CalendarDay, days: CalendarDay[]): { range: StayRange; error: string | null } {
  const picking = !!range.checkIn && !range.checkOut;
  if (picking && range.checkIn && day.date > range.checkIn) {
    const err = rangeError(days, range.checkIn, day.date);
    return err ? { range, error: err } : { range: { checkIn: range.checkIn, checkOut: day.date }, error: null };
  }
  if (!day.available) return { range, error: null };
  return { range: { checkIn: day.date, checkOut: null }, error: null };
}

/** Calendar days grouped by month, each month padded at the start so Monday is the first column (null = blank cell). */
export function monthGrid(days: CalendarDay[]): { key: string; title: string; cells: (CalendarDay | null)[] }[] {
  const out: { key: string; title: string; cells: (CalendarDay | null)[] }[] = [];
  for (const day of days) {
    const d = parseIsoDate(day.date);
    if (!d) continue;
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    let m = out[out.length - 1];
    if (!m || m.key !== key) {
      m = { key, title: monthTitle(d.getFullYear(), d.getMonth()), cells: Array.from({ length: (d.getDay() + 6) % 7 }, () => null) };
      out.push(m);
    }
    m.cells.push(day);
  }
  return out;
}

export const priceChip = (amount: number, currency = 'TRY'): string =>
  `${currency === 'TRY' ? '₺' : currency === 'EUR' ? '€' : currency === 'USD' ? '$' : `${currency} `}${compactPrice(amount)}`;

/** Nights of the visible month whose price is the lowest (Ege dot). Empty when every price is the same. */
export function cheapestNights(days: (CalendarDay | null)[]): Set<string> {
  const priced: { date: string; amount: number }[] = [];
  for (const d of days) if (d && d.available && d.price) priced.push({ date: d.date, amount: d.price.amount });
  if (priced.length === 0) return new Set();
  const values = priced.map((d) => d.amount);
  const min = Math.min(...values);
  if (min === Math.max(...values)) return new Set();
  return new Set(priced.filter((d) => d.amount === min).map((d) => d.date));
}

/** Sum of the shown nightly prices of [checkIn, checkOut). complete=false when a night has no price. */
export function rangeTotal(days: CalendarDay[], checkIn: string, checkOut: string): { nights: number; total: number; currency: string; complete: boolean } {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const start = parseIsoDate(checkIn);
  const nights = nightsBetween(checkIn, checkOut);
  let total = 0;
  let complete = nights > 0;
  let currency = 'TRY';
  for (let i = 0; start && i < nights; i++) {
    const d = byDate.get(isoDate(addDays(start, i)));
    if (d?.price) { total += d.price.amount; currency = d.price.currency; } else complete = false;
  }
  return { nights, total, currency, complete };
}

/** "3 gece · 01.12 - 04.12". */
export const rangeSummaryText = (checkIn: string, checkOut: string): string =>
  `${nightsBetween(checkIn, checkOut)} gece · ${ddMM(checkIn)} - ${ddMM(checkOut)}`;

/** Sticky bar label: the sum of the shown nightly prices. */
export const totalFromText = (total: number, currency = 'TRY'): string => `${priceChip(total, currency)}'den başlayan toplam`;

/** Index of the month a stay starts in (0 when unknown). */
export function monthIndexFor(months: { cells: (CalendarDay | null)[] }[], iso: string | null): number {
  if (!iso) return 0;
  const i = months.findIndex((m) => m.cells.some((c) => c?.date === iso));
  return i < 0 ? 0 : i;
}

/** Airports of the hotel city (folded city equality), in API order. */
export function airportsForCity(airports: AirportSuggestion[], city: string): AirportSuggestion[] {
  const c = fold(city);
  return c ? airports.filter((a) => fold(a.city) === c) : [];
}

/** The terminal city spelling that equals the hotel city (folded), or null when buses do not go there. */
export function busCityFor(terminals: { city: string }[], city: string): string | null {
  const c = fold(city);
  return (c && terminals.find((t) => fold(t.city) === c)?.city) || null;
}

/** The province to retry a lookup with: only when known and different from the city (folded). */
export function fallbackPlace(city: string, province: string | null | undefined): string | null {
  const p = province?.trim();
  if (!p) return null;
  return fold(p) && fold(p) !== fold(city) ? p : null;
}

export const airportFallbackNote = (city: string, province: string): string => `${city} için ${province} havalimanları gösteriliyor.`;

/** Note under the destination when the hotel town got an explicit nearest-airport list (SEARCH-DISCOVERY-CONTRACT 24.3). */
export const nearestAirportsNote = (city: string): string => `${city.trim()} için en yakın havalimanları gösteriliyor.`;

/** The airport with this IATA code among the search results of `/api/airports/search?q=<code>`, or null. */
export function airportByCode(found: AirportSuggestion[], code: string): AirportSuggestion | null {
  const c = code.trim().toUpperCase();
  return found.find((a) => a.iataCode.toUpperCase() === c) ?? null;
}

/**
 * Decision order of the flight leg: (1) airports of the hotel city, (2) the nearest list of the area lookup (given
 * order), (3) the airports of the province. The note is null for the city hit and for nothing found.
 */
export function airportDecision(
  city: string,
  cityList: AirportSuggestion[],
  nearestList: AirportSuggestion[],
  province: string | null,
  provinceList: AirportSuggestion[],
): { list: AirportSuggestion[]; note: string | null } {
  if (cityList.length > 0) return { list: cityList, note: null };
  if (nearestList.length > 0) return { list: nearestList, note: nearestAirportsNote(city) };
  if (province && provinceList.length > 0) return { list: provinceList, note: airportFallbackNote(city, province) };
  return { list: cityList, note: null };
}

/** Dead-end text of the bus screens (UX-FIXES 9): no trip on the chosen day, or no bus service to the city at all. */
export const NO_BUS_TEXT = 'Bu tarihte otobüs yok. Uçak ya da araç kiralama seçeneklerine bakın.';
export const NO_BUS_CITY_TEXT = 'Bu şehre otobüs seferi yok. Uçak ya da araç kiralama seçeneklerine bakın.';

/** True when the loaded low-fare strip has no trip on `date`. Unknown (not loaded or empty list) is never "no bus". */
export function noBusOnDate(days: { date: string; minPrice: number | null }[] | null | undefined, date: string): boolean {
  if (!days || days.length === 0) return false;
  return !days.some((d) => d.date === date && d.minPrice !== null);
}
export const busFallbackNote = (city: string, province: string): string => `${city} için ${province} otogarları gösteriliyor.`;

/** Flight leg search: adults = min(plan adults, 9) (a flight takes 1 to 9 passengers); the trip's children and infants ride along (FLIGHT-CHILDREN-CONTRACT 5). */
export const flightQuery = (from: string, to: string, date: string, planAdults = 1, ages: { childAges?: number[]; infantAges?: number[] } = {}) => ({
  from, to, date, adults: planFlightAdults(planAdults),
  ...(ages.childAges && ages.childAges.length > 0 ? { childAges: [...ages.childAges] } : {}),
  ...(ages.infantAges && ages.infantAges.length > 0 ? { infantAges: [...ages.infantAges] } : {}),
});

/** Offer link of a planner flight leg: adults always, ages only when there are any. */
export const flightLegOfferHref = (offerId: string, q: { adults: number; childAges?: number[]; infantAges?: number[] }): string =>
  `/flight/${offerId}?${new URLSearchParams({ adults: String(q.adults), ...(q.childAges?.length ? { childAges: q.childAges.join(',') } : {}), ...(q.infantAges?.length ? { infantAges: q.infantAges.join(',') } : {}) }).toString()}`;

/** Passenger count carried by the planner's bus link (`adults` param): 1 to 99, anything else is no hint. */
export function parseAdultsParam(v: string | string[] | undefined): number | null {
  const raw = Array.isArray(v) ? v[0] : v;
  if (!raw || !/^\d{1,2}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 ? n : null;
}

/** Hint on the bus tab for a planner trip (not enforced). */
export const busAdultsHint = (n: number): string => `Planınızda ${n} yolcu var: ${n} koltuk seçin.`;

export interface PlanStay { checkIn: string; checkOut: string }

/** Car rental times of the stay: pickup on the check-in day 12:00, return on the check-out day 10:00 (local). */
export function carTimes(stay: PlanStay): { pickupAt: Date; returnAt: Date } | null {
  const a = parseIsoDate(stay.checkIn);
  const b = parseIsoDate(stay.checkOut);
  if (!a || !b) return null;
  return { pickupAt: new Date(a.getFullYear(), a.getMonth(), a.getDate(), 12, 0), returnAt: new Date(b.getFullYear(), b.getMonth(), b.getDate(), 10, 0) };
}

/** Moves an ISO date by n days, never before the Istanbul day of `today` (returns null then). */
export function shiftDate(iso: string, n: number, today: Date = new Date()): string | null {
  const d = parseIsoDate(iso);
  if (!d) return null;
  const next = addDays(d, n);
  const nextIso = isoDate(next);
  return nextIso < istanbulTodayIso(today) ? null : nextIso;
}

/** The hotel cart label ends with "checkIn - checkOut" (see quote/[id].tsx). */
export const hotelInCart = (items: CartItem[], stay: PlanStay) =>
  items.some((i) => i.vertical === 'HOTEL' && ((i.stay?.checkIn === stay.checkIn && i.stay.checkOut === stay.checkOut) || i.label.endsWith(`${stay.checkIn} - ${stay.checkOut}`)));

export const flightInCart = (items: CartItem[], offerId: string) =>
  items.some((i) => i.vertical === 'FLIGHT' && i.request.offerId === offerId);

/** A car item picked up on the check-in day and returned on the check-out day. */
export const carInCart = (items: CartItem[], stay: PlanStay) => items.some((i) => i.vertical === 'CAR'
  && typeof i.request.pickupAt === 'string' && i.request.pickupAt.startsWith(stay.checkIn)
  && typeof i.request.returnAt === 'string' && i.request.returnAt.startsWith(stay.checkOut));

export interface PlanProgress { hotel: boolean; flights: number; car: boolean }

/** What of the plan is already in the cart (derived, never from callbacks). */
export function planProgress(items: CartItem[], stay: PlanStay | null, flightIds: string[] = []): PlanProgress {
  return {
    hotel: stay ? hotelInCart(items, stay) : false,
    flights: flightIds.filter((id) => flightInCart(items, id)).length,
    car: stay ? carInCart(items, stay) : false,
  };
}

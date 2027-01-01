/**
 * Web trip planner (TRIP-PLANNER-CONTRACT.md section 6): API calls on top, pure helpers below, sessionStorage
 * wrappers at the bottom. The plan holds no personal data (city, adults, hotel id/name/city, dates, transport).
 */
import { api } from './api';
import { dayMonthText as shortDayMonth, dayMonthYearText } from './short-date';
import { foldPlace } from './places';
import type { CartItem } from './cart';
import type { PackagePreset } from './curated-packages';
import { clampRooms, moreRoomsOf, planRoomsEmptyText, roomsForParty } from './rooms';
// Import-free t() default so node tests load the file as is (I18N-GLOSSARY: `t: TFn = trT` last).
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export { roomsForParty, roomSplitText, clampRooms, nightlyForText, roomsSubtitle } from './rooms';

export interface Money { amount: number; currency: string }
export interface CalendarDay { date: string; available: boolean; price: Money | null }
export type PlanSort = 'price' | 'rating' | 'stars';
export interface DiscoverItem {
  id: string;
  name: string;
  city: string;
  country?: string | null;
  /** street address; the district grouping of 12.1 reads it (lib/hotel-area.ts) */
  address?: string | null;
  starRating: number;
  averageScore?: number | null;
  reviewCount?: number | null;
  coverMediaId?: string | null;
  coverCredit?: string | null;
  fromPrice: Money | null;
  fromDate: string | null;
  availableNights: number;
}
export interface PlanAirport { iataCode: string; name: string; city: string }
export interface PlanTerminal { city: string }
export interface PlanBranch { id: string; name: string; city: string; openTime?: string; closeTime?: string }

export const PLAN_DISCOVER_DAYS = 30;
export const PLAN_CALENDAR_DAYS = 60;
export const PLAN_PAGE_SIZE = 10;
export const PLAN_MIN_ADULTS = 1;
export const PLAN_MAX_ADULTS = 10;
export const PAST_DATE_TEXT = 'Seçilen tarih geçmişte kaldı. Lütfen tarihi yenileyin.';

/** Server error text for the planner: past-date codes get a Turkish text, others keep the server message. */
export function planErrorText(code: string | null | undefined, message: string, t: TFn = trT): string {
  return code === 'INVALID_DATES' || code === 'INVALID_DATE_RANGE' ? t(PAST_DATE_TEXT) : message;
}

export const RANGE_UNAVAILABLE_TEXT = 'Seçtiğiniz aralıkta müsait olmayan gece var.';
export const RANGE_ORDER_TEXT = 'Çıkış tarihi giriş tarihinden sonra olmalı.';

const enc = encodeURIComponent;

// ── Query builders ──────────────────────────────────────────────────────────

export function discoverQuery(p: { city?: string; adults: number; from: string; page: number; sort: PlanSort; size?: number; days?: number; maxPrice?: number | null; childrenAges?: number[]; rooms?: number | null; amenities?: string[] }): string {
  const params = new URLSearchParams();
  if (p.city && p.city.trim()) params.set('city', p.city.trim());
  params.set('adults', String(p.adults));
  if (p.rooms && p.rooms > 1) params.set('rooms', String(p.rooms));
  params.set('from', p.from);
  params.set('days', String(p.days ?? PLAN_DISCOVER_DAYS));
  params.set('page', String(p.page));
  params.set('size', String(p.size ?? PLAN_PAGE_SIZE));
  params.set('sort', p.sort);
  if (p.maxPrice) params.set('maxPrice', String(p.maxPrice));
  for (const a of p.childrenAges ?? []) params.append('childrenAges', String(a));
  if (p.amenities?.length) params.set('amenities', p.amenities.join(','));
  return params.toString();
}

/** Hotel children of a plan: its children (2-17) and lap infants (0-1, counted as hotel children); [] for adult-only plans. */
export function planChildrenAges(plan: { childAges?: number[]; infantAges?: number[] } | null | undefined): number[] {
  return [...(plan?.childAges ?? []), ...(plan?.infantAges ?? [])];
}

export function calendarQuery(p: { from: string; adults: number; days?: number; childrenAges?: number[]; rooms?: number | null }): string {
  const params = new URLSearchParams({ from: p.from, days: String(p.days ?? PLAN_CALENDAR_DAYS), adults: String(p.adults), rooms: String(p.rooms && p.rooms >= 1 ? p.rooms : 1) });
  for (const a of p.childrenAges ?? []) params.append('childrenAges', String(a));
  return params.toString();
}

/** Results page of step 1: `/plan?city=..&adults=..&from=..`; `area` is the district picked in the city box (12.1). */
export function planUrl(city: string, adults: number, from: string, maxPrice?: number | null, area?: string | null, rooms?: number | null): string {
  const params = new URLSearchParams({ city: city.trim(), adults: String(adults), from });
  if (rooms && rooms >= 1) params.set('rooms', String(rooms));
  if (maxPrice) params.set('maxPrice', String(maxPrice));
  if (area?.trim()) params.set('area', area.trim());
  return `/plan?${params.toString()}`;
}

/** Heading of the planner's hotel list: "Kaş (Antalya) otelleri" for a district, else "Antalya otelleri". */
export const planListHeading = (city: string, area?: string | null, t: TFn = trT): string =>
  (area?.trim() ? t('{area} ({city}) otelleri', { area: area.trim(), city }) : t('{city} otelleri', { city }));

/** "Butce (gecelik)" radios of step 1: the nightly cap sent to discover as maxPrice (null = Fark etmez). */
export const PLAN_BUDGETS = [
  { value: null, label: 'Fark etmez' },
  { value: 1500, label: "1.500 TL'ye kadar" },
  { value: 3000, label: "3.000 TL'ye kadar" },
  { value: 5000, label: "5.000 TL'ye kadar" },
] as const;

/** maxPrice from the query: only one of the offered caps, else null (no filter). */
export function parseMaxPrice(v: string | number | null | undefined): number | null {
  const n = typeof v === 'number' ? v : Number(v);
  return PLAN_BUDGETS.some(b => b.value !== null && b.value === n) ? n : null;
}

/** " · en fazla 3.000 TL/gece" for the results subtitle, empty without a budget. */
export const budgetText = (maxPrice: number | null | undefined, t: TFn = trT): string =>
  (maxPrice ? ` · ${t('en fazla {price} TL/gece', { price: compactPrice(maxPrice) })}` : '');
export const EMPTY_TEXT = 'Bu dönemde bu şehirde boş oda bulunamadı.';
export const EMPTY_BUDGET_TEXT = 'Bu bütçeyle seçtiğiniz dönemde boş oda bulunamadı.';
export const emptyText = (maxPrice: number | null | undefined, rooms?: number | null, adults?: number | null, children = 0, t: TFn = trT): string =>
  (maxPrice ? t(EMPTY_BUDGET_TEXT) : rooms && adults && moreRoomsOf(rooms, adults, children) !== null ? planRoomsEmptyText(rooms, t) : t(EMPTY_TEXT));

// ── Rooms of the plan (PERSONA-FIXES 13.5) ──────────────────────────────────

/** Hotel children of a party: its children and lap infants. */
export const partyChildren = (ages: { childAges?: number[]; infantAges?: number[] } | null | undefined): number =>
  (ages?.childAges?.length ?? 0) + (ages?.infantAges?.length ?? 0);

/** Rooms of a plan: its own value (kept between 1 and min(10, adults)) or, until changed, the party default. */
export const planRooms = (plan: { adults: number; rooms?: number; childAges?: number[]; infantAges?: number[] }): number =>
  clampRooms(plan.rooms, plan.adults, partyChildren(plan));

/** Rooms of the `rooms` address parameter; a missing or broken value gives the party default (old links). */
export const parsePlanRooms = (v: string | number | null | undefined, adults: number, children: number): number =>
  clampRooms(v === null || v === undefined || v === '' ? undefined : v, adults, children);

/** The value for the address and the saved plan: undefined while it equals the party default. */
export const customRooms = (rooms: number, adults: number, children: number): number | undefined =>
  rooms === roomsForParty(adults, children) ? undefined : rooms;

/** "Ne zaman?" chips of step 1: each a 30-day discover window starting `offset` days after today. */
export const PLAN_WINDOWS = [
  { offset: 0, label: 'Önümüzdeki 30 gün' },
  { offset: 30, label: '1-2 ay sonra' },
  { offset: 60, label: '2-3 ay sonra' },
] as const;

/** Window start from the query: a valid ISO date not before today, else today. */
export function parseFrom(v: string | null | undefined, today: string): string {
  return v && ISO.test(v) && v >= today ? v : today;
}

/** Results subtitle text of the window starting at `from`. */
export function windowText(from: string, today: string, t: TFn = trT): string {
  const w = PLAN_WINDOWS.find(x => addDays(today, x.offset) === from);
  return w ? t(w.label) : t('{from} itibarıyla 30 gün', { from: ddMMyyyy(from, tLocale(t)) });
}

/** Query of the existing flight / bus searches; `adults` (plan passengers) is added when given, the bus leg of the
 *  planner also carries the plan's children and infants (PERSONA-FIXES 12.2) and `leg=return` for the return leg (12.9). */
export const legQuery = (from: string, to: string, date: string, adults?: number, party?: { children?: number; infants?: number; ret?: boolean }) =>
  new URLSearchParams({
    from, to, date, ...(adults ? { adults: String(adults) } : {}),
    ...(adults && party?.children ? { children: String(party.children) } : {}),
    ...(adults && party?.infants ? { infants: String(party.infants) } : {}),
    ...(party?.ret ? { leg: 'return' } : {}),
  }).toString();

/** Flights sell 1..9 passengers per booking. */
export const PLAN_FLIGHT_MAX_ADULTS = 9;
export const flightLegAdults = (planAdults: number) => Math.min(Math.max(1, Math.floor(planAdults) || 1), PLAN_FLIGHT_MAX_ADULTS);
export const FLIGHT_LEG_LIMIT_NOTE = 'Uçak ayağı en fazla 9 yolcu için aranır.';

// ── Planner bus party and travel days (PERSONA-FIXES 12.2, 12.3, 12.9; same cases as mobile features/plan/plan.ts) ──

export interface BusParty { adults: number; children: number; infants: number }

/** The party of a planner bus link: `adults` 1..99 is required (old links carry only it), `children` 0..99 and
 *  `infants` 0..adults are optional; null when the link is not from the planner. */
export function parseBusParty(get: (k: string) => string | null | undefined): BusParty | null {
  const num = (k: string) => { const v = get(k)?.trim(); return v && /^\d{1,2}$/.test(v) ? Number(v) : 0; };
  const adults = num('adults');
  if (adults < 1) return null;
  return { adults, children: num('children'), infants: Math.min(num('infants'), adults) };
}

/** Seats of a bus party: adults and children (2-17); a baby (0-1) sits on a lap. */
export const busSeatsNeeded = (p: BusParty): number => p.adults + p.children;

/** "Planınızda 2 yetişkin, 1 çocuk, 1 bebek var: 3 koltuk seçin. Bebek kucakta yolculuk eder." (zero parts left out). */
export function busPartyHint(p: BusParty | null, t: TFn = trT): string | null {
  if (!p) return null;
  const parts = [t('{adults} yetişkin', { adults: p.adults }), ...(p.children ? [t('{children} çocuk', { children: p.children })] : []),
    ...(p.infants ? [t('{count} bebek', { count: p.infants })] : [])];
  const seats = t('Planınızda {join} var: {count} koltuk seçin.', { join: parts.join(', '), count: busSeatsNeeded(p) });
  return p.infants ? `${seats} ${t('Bebek kucakta yolculuk eder.')}` : seats;
}

/** Bus page hint when the planner passes its party (`adults`, `children`, `infants`): null for a missing/invalid value. */
export const busPlanHint = (get: (k: string) => string | null | undefined, t: TFn = trT): string | null => busPartyHint(parseBusParty(get), t);

/** The planner params of a bus link that a new search on the bus page keeps (party and leg). */
export function planBusParams(get: (k: string) => string | null | undefined): Record<string, string> {
  const p = parseBusParty(get);
  if (!p) return {};
  return {
    adults: String(p.adults), ...(p.children ? { children: String(p.children) } : {}), ...(p.infants ? { infants: String(p.infants) } : {}),
    ...(get('leg') === 'return' ? { leg: 'return' } : {}),
  };
}

/** The date label of the bus search: "Dönüş tarihi" for the planner's return leg (12.9). */
export const busDateLabel = (get: (k: string) => string | null | undefined, t: TFn = trT): string =>
  (get('leg') === 'return' && parseBusParty(get) ? t('Dönüş tarihi') : t('Tarih'));

export const busSeatShortText = (needed: number, chosen: number, t: TFn = trT): string | null =>
  (chosen < needed ? t('Planınızda {needed} kişi için koltuk gerekiyor, bu seferde {chosen} koltuk seçtiniz.', { needed, chosen }) : null);

const UNIT_ABL = ['dan', 'den', 'den', 'ten', 'ten', 'ten', 'dan', 'den', 'den', 'dan'];
const TEN_ABL: Record<number, string> = { 1: 'dan', 2: 'den', 3: 'dan', 4: 'tan', 5: 'den' };
/** "05:00'ten", "21:30'dan": the ablative suffix follows the last number read aloud. */
export function clockFrom(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const n = m ? m : h;
  const suffix = n % 10 ? UNIT_ABL[n % 10] : n ? TEN_ABL[Math.floor(n / 10)] ?? 'dan' : 'dan';
  return `${hhmm}'${suffix}`;
}

const localDay = (t: string | null | undefined) => (t && /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null);
const localClock = (t: string) => (/T(\d{2}:\d{2})/.exec(t)?.[1] ?? '00:00');

/** Outbound leg arriving (Istanbul local time) on a later day than the check-in: the first night is spent on the road. */
export function arrivalNightText(checkIn: string, arriveAt: string | null | undefined, t: TFn = trT): string | null {
  const day = localDay(arriveAt);
  if (!arriveAt || !day || day <= checkIn) return null;
  // The ablative suffix ("05:00'ten") is Turkish grammar: other languages get the plain clock.
  const clock = localClock(arriveAt);
  const at = t('Ocak') === 'Ocak' ? clockFrom(clock) : clock;
  return t('Otele {day} saat {arriveAt} sonra varırsınız, {checkIn} gecesi yolda geçer.', { day: ddMM(day, tLocale(t)), arriveAt: at, checkIn: ddMM(checkIn, tLocale(t)) });
}

/** Return leg leaving (Istanbul local time) before the check-out day: the last night is not spent at the hotel. */
export function returnNightText(checkOut: string, departAt: string | null | undefined, t: TFn = trT): string | null {
  const day = localDay(departAt);
  if (!day || day >= checkOut) return null;
  return t('Dönüşünüz {day}, otel çıkışınız {checkOut}: son gece otelde kalmazsınız.', { day: ddMM(day, tLocale(t)), checkOut: ddMM(checkOut, tLocale(t)) });
}

export const BUS_NEXT_DAY_TEXT = 'Ertesi gün varır, ilk gece yolda geçer';
/** A trip of the bus list opened from the planner that leaves by the check-in day and arrives after it. */
export function arrivesAfterCheckIn(checkIn: string | null | undefined, departAt: string, arriveAt: string | null | undefined): boolean {
  const d = localDay(departAt), a = localDay(arriveAt);
  return !!checkIn && !!d && !!a && d <= checkIn && a > checkIn;
}

export const planApi = {
  discover: (q: Parameters<typeof discoverQuery>[0]) => api.getWithTotal<DiscoverItem>(`/api/hotels/discover?${discoverQuery(q)}`),
  calendar: (hotelId: string, q: Parameters<typeof calendarQuery>[0]) =>
    api.get<CalendarDay[]>(`/api/hotels/${enc(hotelId)}/calendar?${calendarQuery(q)}`),
  airports: (city: string) => api.get<PlanAirport[]>(`/api/airports/search?${new URLSearchParams({ q: city.trim().slice(0, 50), limit: '20' })}`),
  area: (city: string) => api.get<{ city: string; province: string | null; airports?: string[] }>(`/api/hotels/area?${new URLSearchParams({ city: city.trim() })}`),
  terminals: (city: string) => api.get<PlanTerminal[]>(`/api/bus-terminals?${new URLSearchParams({ q: city.trim(), limit: '50' })}`),
  branches: (city: string) => api.get<PlanBranch[]>(`/api/car-branches?${new URLSearchParams({ q: city.trim() })}`),
};

// ── Dates (ISO yyyy-mm-dd, UTC calendar arithmetic) ─────────────────────────

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const p2 = (n: number) => String(n).padStart(2, '0');

function parts(iso: string): [number, number, number] | null {
  const m = ISO.exec(iso);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function addDays(iso: string, n: number): string {
  const p = parts(iso);
  if (!p) return iso;
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  const a = parts(checkIn), b = parts(checkOut);
  if (!a || !b) return 0;
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86_400_000);
}

/** "12 Aralık". */
export function dayMonthText(iso: string, t: TFn = trT): string {
  const p = parts(iso);
  return p ? t('{day} {month}', { day: p[2], month: t(MONTHS[p[1] - 1]) }) : iso;
}
/** "17.01" (English "17 Jan") and "17.01.2027" (English "17/01/2027"), I18N-GLOSSARY dates. */
export function ddMM(iso: string, locale = 'tr-TR'): string {
  return parts(iso) ? shortDayMonth(iso, locale) : iso;
}
export function ddMMyyyy(iso: string, locale = 'tr-TR'): string {
  return parts(iso) ? dayMonthYearText(iso, locale) : iso;
}
/** The date locale of a text function: the dictionary answers "Ocak" in Turkish only. */
const tLocale = (t: TFn): string => (t('Ocak') === 'Ocak' ? 'tr-TR' : 'en-GB');

/** "dd.MM.yyyy - dd.MM.yyyy · N gece". */
export function stayText(checkIn: string, checkOut: string, t: TFn = trT): string {
  return `${ddMMyyyy(checkIn, tLocale(t))} - ${ddMMyyyy(checkOut, tLocale(t))} · ${t('{count} gece', { count: nightsBetween(checkIn, checkOut) })}`;
}

/** Moves a date by n days, null when that would be before today. */
export function shiftDate(iso: string, n: number, today: string): string | null {
  const next = addDays(iso, n);
  return next < today ? null : next;
}

// ── Prices and calendar ─────────────────────────────────────────────────────

/** "1.250" (rounded, dot thousands separator, no currency). */
export function compactPrice(amount: number): string {
  const n = Math.round(amount);
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return n < 0 ? `-${digits}` : digits;
}

export const currencyText = (c: string) => (c === 'TRY' ? 'TL' : c);

/** Screen reader text of a day cell: "12 Aralık, 1.250 TL" or "12 Aralık, dolu". */
export function dayCellLabel(day: CalendarDay): string {
  const base = dayMonthText(day.date);
  if (!day.available) return `${base}, dolu`;
  return day.price ? `${base}, ${compactPrice(day.price.amount)} ${currencyText(day.price.currency)}` : base;
}

/** Null when every night of [checkIn, checkOut) is an available calendar day, else the field error. */
export function rangeError(days: CalendarDay[], checkIn: string, checkOut: string): string | null {
  const n = nightsBetween(checkIn, checkOut);
  if (!parts(checkIn) || n < 1) return RANGE_ORDER_TEXT;
  const byDate = new Map(days.map(d => [d.date, d]));
  for (let i = 0; i < n; i++) {
    if (!byDate.get(addDays(checkIn, i))?.available) return RANGE_UNAVAILABLE_TEXT;
  }
  return null;
}

export interface StayRange { checkIn: string | null; checkOut: string | null }

/** Available nights can be clicked; while a check-out is being picked, every later day too (check-out day may be full). */
export function isDayClickable(day: CalendarDay, range: StayRange): boolean {
  if (day.available) return true;
  return !!range.checkIn && !range.checkOut && day.date > range.checkIn;
}

/** First click = check-in, second (later) click = check-out; a click on the same/earlier day or after a full range restarts. */
export function clickDay(range: StayRange, day: CalendarDay, days: CalendarDay[]): { range: StayRange; error: string | null } {
  if (range.checkIn && !range.checkOut && day.date > range.checkIn) {
    const err = rangeError(days, range.checkIn, day.date);
    return err ? { range, error: err } : { range: { checkIn: range.checkIn, checkOut: day.date }, error: null };
  }
  if (!day.available) return { range, error: null };
  return { range: { checkIn: day.date, checkOut: null }, error: null };
}

export function inRange(date: string, range: StayRange): boolean {
  if (!range.checkIn) return false;
  if (!range.checkOut) return date === range.checkIn;
  return date >= range.checkIn && date <= range.checkOut;
}

export interface CalendarMonth { key: string; title: string; cells: (CalendarDay | null)[] }

/** Days grouped by month, padded at the start so Monday is the first column (null = blank cell). */
export function monthGrid(days: CalendarDay[], t: TFn = trT): CalendarMonth[] {
  const out: CalendarMonth[] = [];
  for (const day of days) {
    const p = parts(day.date);
    if (!p) continue;
    const key = `${p[0]}-${p2(p[1])}`;
    let m = out[out.length - 1];
    if (!m || m.key !== key) {
      const weekday = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
      m = { key, title: `${t(MONTHS[p[1] - 1])} ${p[0]}`, cells: Array.from({ length: (weekday + 6) % 7 }, () => null) };
      out.push(m);
    }
    m.cells.push(day);
  }
  return out;
}

export const dayNumber = (iso: string) => parts(iso)?.[2] ?? 0;

// ── Places of the hotel city ────────────────────────────────────────────────

export function airportsForCity(airports: PlanAirport[], city: string): PlanAirport[] {
  const c = foldPlace(city);
  return c ? airports.filter(a => foldPlace(a.city) === c) : [];
}

/** The terminal city spelling equal to the hotel city (folded), or null when buses do not go there. */
export function busCityFor(terminals: PlanTerminal[], city: string): string | null {
  const c = foldPlace(city);
  return (c && terminals.find(t => foldPlace(t.city) === c)?.city) || null;
}

export function branchesForCity(branches: PlanBranch[], city: string): PlanBranch[] {
  const c = foldPlace(city);
  return c ? branches.filter(b => foldPlace(b.city) === c) : [];
}

/** Car rental of the stay: pickup on the check-in day 12:00, return on the check-out day 10:00 (local, editable). */
export function carTimes(checkIn: string, checkOut: string) {
  return { pickupDate: checkIn, pickupTime: '12:00', returnDate: checkOut, returnTime: '10:00' };
}

export function clampAdults(value: unknown): number {
  const n = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return 2;
  return Math.min(PLAN_MAX_ADULTS, Math.max(PLAN_MIN_ADULTS, Math.round(n)));
}

export function parseSort(v: string | null | undefined): PlanSort {
  return v === 'rating' || v === 'stars' ? v : 'price';
}

// ── Cart progress (derived from the cart, never from callbacks) ─────────────

/** The quote page labels hotel items "{hotel name} - {room type}" (quotes/[id]/page.tsx). */
export const hotelInCart = (items: CartItem[], hotelName: string) =>
  !!hotelName && items.some(i => i.vertical === 'HOTEL' && i.label.startsWith(`${hotelName} - `));

export const flightInCart = (items: CartItem[], offerId: string) =>
  items.some(i => i.vertical === 'FLIGHT' && i.request.offerId === offerId);

/** Local Europe/Istanbul day (YYYY-MM-DD) of an instant (fixed UTC+3); offsetless times are taken as local. */
export function istanbulDay(iso: string): string {
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(iso)) return iso.slice(0, 10);
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso.slice(0, 10) : new Date(t + 3 * 3600_000).toISOString().slice(0, 10);
}

type TripOffer = { flightNumber: string; departureTime: string; cabin?: string };

const tripMatches = (i: CartItem, o: TripOffer) => i.vertical === 'FLIGHT' && !!i.trip
  && i.trip.flightNumber === o.flightNumber && i.trip.departureDate === istanbulDay(o.departureTime)
  && (!i.trip.cabin || i.trip.cabin === o.cabin);

/** Offers of a flight leg that a cart flight item (display trip) already covers: flight number, departure day and cabin
 *  (old items without a cabin match by flight number and day only). */
export function offersInCart<T extends TripOffer>(items: CartItem[], offers: T[]): T[] {
  return offers.filter(o => items.some(i => tripMatches(i, o)));
}

/** Display-only total of the cart items that cover an offer of this leg (same match as the planner "Sepette"). Null when none. */
export function legCartTotal<T extends TripOffer>(items: CartItem[], offers: T[]): { total: number; currency: string } | null {
  let total = 0;
  let currency: string | null = null;
  let found = false;
  for (const i of items) {
    if (!offers.some(o => tripMatches(i, o))) continue;
    found = true;
    total += i.amount ?? 0;
    currency = currency ?? i.currency;
  }
  return found ? { total, currency: currency ?? 'TRY' } : null;
}

export type LegCartEntry = { flightNumber: string; departureTime: string; cabin?: string; passengers: number };

/** Leg header entries: one per matching cart item (not per offer), with the first matching offer's time and the passenger count (old items = 1). */
export function legCartEntries<T extends TripOffer>(items: CartItem[], offers: T[]): LegCartEntry[] {
  const out: LegCartEntry[] = [];
  for (const i of items) {
    const o = offers.find(x => tripMatches(i, x));
    const n = i.trip?.passengers;
    if (o) out.push({ flightNumber: o.flightNumber, departureTime: o.departureTime, cabin: i.trip?.cabin ?? o.cabin, passengers: typeof n === 'number' && n >= 1 ? Math.floor(n) : 1 });
  }
  return out;
}

/** One "Sepette" entry: "WD5335 11:45 Ekonomi, 2 yolcu" (no count for 1 passenger). */
export function legEntryText(e: LegCartEntry, clock: string, cabinLabel?: string, t: TFn = trT): string {
  return `${e.flightNumber} ${clock}${e.cabin ? ` ${cabinLabel ?? e.cabin}` : ''}${e.passengers > 1 ? `, ${t('{count} yolcu', { count: e.passengers })}` : ''}`;
}

/** The bus page labels items "{fromCity} - {toCity} koltuk ..." (bus/page.tsx). */
export const busInCart = (items: CartItem[], fromCity: string, toCity: string) =>
  items.some(i => i.vertical === 'BUS' && foldPlace(i.label).startsWith(`${foldPlace(fromCity)} - ${foldPlace(toCity)} `));

/**
 * One bus leg of the planner. A bus cart item carries no date (only tripId/fromSeq/toSeq in the request and the label
 * "{from} - {to} koltuk ..."), so the leg counts when the route matches and its tripId is one of the trips the
 * transport page listed for that leg's date.
 */
export const busLegInCart = (items: CartItem[], fromCity: string, toCity: string, tripIds: string[]) =>
  busLegItems(items, fromCity, toCity, tripIds).length > 0;

/** The cart items of a planner bus leg (rule of `busLegInCart`). */
export const busLegItems = (items: CartItem[], fromCity: string, toCity: string, tripIds: string[]) =>
  items.filter(i => i.vertical === 'BUS' && typeof i.request.tripId === 'string' && tripIds.includes(i.request.tripId)
    && foldPlace(i.label).startsWith(`${foldPlace(fromCity)} - ${foldPlace(toCity)} `));

/** The cart items of a planner flight leg (rule of `offersInCart`). */
export const flightLegItems = <T extends TripOffer>(items: CartItem[], offers: T[]) => items.filter(i => offers.some(o => tripMatches(i, o)));

/** The contact phone typed for the planned outbound bus, filled into the return search (12.9); '' when none. */
export function outboundBusPhone(items: CartItem[], plan: PlanLegFields | null | undefined): string {
  const hit = [...items].reverse().find(i => i.vertical === 'BUS' && itemLeg(i, plan) === 'OUT' && typeof i.request.contactPhone === 'string');
  return hit ? String(hit.request.contactPhone) : '';
}

/** A car picked up on the check-in day and returned on the check-out day. */
export const carInCart = (items: CartItem[], checkIn: string, checkOut: string) => items.some(i => i.vertical === 'CAR'
  && typeof i.request.pickupAt === 'string' && i.request.pickupAt.startsWith(checkIn)
  && typeof i.request.returnAt === 'string' && i.request.returnAt.startsWith(checkOut));

export interface CartLegs { outbound: boolean; ret: boolean }

/**
 * Which legs of the stay the cart already covers. Flights are told apart by their departure day (on or before the
 * check-in day = outbound, on or after the check-out day = return); a bus item carries only its route label
 * "{from} - {to} koltuk ...", so a route into the hotel city is the outbound and out of it the return leg.
 */
export function cartLegs(items: CartItem[], plan: PlanLegFields | null | undefined): CartLegs {
  const legs: CartLegs = { outbound: false, ret: false };
  for (const i of items) {
    const leg = itemLeg(i, plan);
    if (leg === 'OUT') legs.outbound = true;
    else if (leg === 'RET') legs.ret = true;
  }
  return legs;
}

type PlanLegFields = { checkIn?: string; checkOut?: string; city?: string; hotel?: { city: string }; origin?: { mode: string; value: string } };

/** The planned leg a cart item is (rule of `cartLegs`); a flight whose ends name the plan's origin airport counts by
 *  its ends, so a return that leaves before the check-out day is still the return (12.3). */
export function itemLeg(i: CartItem, plan: PlanLegFields | null | undefined): 'OUT' | 'RET' | null {
  if (!plan?.checkIn || !plan.checkOut) return null;
  if (i.vertical === 'FLIGHT') {
    const o = plan.origin?.mode === 'FLIGHT' ? plan.origin.value : null;
    if (o && i.when?.from === o) return 'OUT';
    if (o && i.when?.to === o) return 'RET';
    const d = i.trip?.departureDate;
    if (!d) return null;
    return d <= plan.checkIn ? 'OUT' : d >= plan.checkOut ? 'RET' : null;
  }
  const city = foldPlace(plan.hotel?.city ?? plan.city);
  if (i.vertical === 'BUS' && city) {
    const m = /^(.+?) - (.+?) koltuk/.exec(foldPlace(i.label));
    if (m && m[2] === city) return 'OUT';
    if (m && m[1] === city) return 'RET';
  }
  return null;
}

/** Seats a planned bus item holds (its passengers). */
const busSeats = (i: CartItem): number => (Array.isArray(i.request.passengers) ? i.request.passengers.length : 0);

/**
 * Hints under a planned leg (transport step and cart, 12.2 and 12.3): too few bus seats for the party, the first night
 * on the road, the last night missed. Information only, never a block. [] when nothing to say.
 */
export function legNotes(i: CartItem, plan: (PlanLegFields & { adults?: number; childAges?: number[] }) | null | undefined, t: TFn = trT): string[] {
  const leg = itemLeg(i, plan);
  if (!leg || !plan?.checkIn || !plan.checkOut) return [];
  const out: string[] = [];
  if (i.vertical === 'BUS' && plan.adults) {
    const short = busSeatShortText(busSeatsNeeded({ adults: plan.adults, children: plan.childAges?.length ?? 0, infants: 0 }), busSeats(i), t);
    if (short) out.push(short);
  }
  const night = leg === 'OUT' ? arrivalNightText(plan.checkIn, i.when?.arriveAt, t) : returnNightText(plan.checkOut, i.when?.departAt, t);
  if (night) out.push(night);
  return out;
}

/** The line of the transport step about the legs, null when nothing was added yet. */
export function legStatusText(legs: CartLegs, t: TFn = trT): string | null {
  if (legs.outbound && legs.ret) return t('Gidiş ve dönüş seferleriniz sepette.');
  if (legs.outbound) return t('Gidiş seferiniz sepette.');
  if (legs.ret) return t('Dönüş seferiniz sepette.');
  return null;
}

/** The call to action after the outbound leg: the return leg is next ("Dönüş seferinizi seçin"). */
export const RETURN_PROMPT = 'Dönüş seferinizi seçin';
export const RETURN_LATER = 'Dönüşü sonra seçerim';

// ── Plan state (sessionStorage) ─────────────────────────────────────────────

export type PlanTransport = 'FLIGHT' | 'BUS' | 'CAR' | 'SELF';
/** Where the traveller starts (the "Nereden?" answer of the transport step), kept so the return leg opens ready. */
export interface PlanOrigin { mode: 'FLIGHT' | 'BUS'; value: string; text: string; /** chosen arrival airport when the hotel city has several */ dest?: string }
export interface PlanHotel { id: string; name: string; city: string }
export interface PlanState {
  city: string;
  /** PERSONA-FIXES 12.1: the district picked in the city box ("Kaş" of "Kaş (Antalya)"), its hotels come first */
  area?: string;
  adults: number;
  /** PERSONA-FIXES 13.5: rooms the customer changed; absent = follows the party (see planRooms) */
  rooms?: number;
  /** discover window start (ISO), the hotel calendar starts here too */
  from?: string;
  /** nightly budget cap of the discover search (absent = no limit) */
  maxPrice?: number;
  hotel?: PlanHotel;
  checkIn?: string;
  checkOut?: string;
  transport?: PlanTransport;
  origin?: PlanOrigin;
  /** D118: the ready-made package this plan was started from ("Paketi planla"). */
  curatedPackage?: PackagePreset;
  /** FLIGHT-CHILDREN-CONTRACT 5: children (2-17) and lap infants (0-1) travelling with the adults. */
  childAges?: number[];
  infantAges?: number[];
  /** z4: total budget (TL) of "Tarihim ve bütçem belli"; the cart and the Bütçe tab compare it, never a block */
  budget?: number;
}

const ostr = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

/** Stored preset back to a PackagePreset, null when malformed. */
export function parsePreset(v: unknown): PackagePreset | null {
  const o = v as Record<string, unknown> | null | undefined;
  if (!o || typeof o !== 'object' || !ostr(o.id) || !ostr(o.title)) return null;
  const mode = o.transportMode === 'FLIGHT' || o.transportMode === 'BUS' || o.transportMode === 'NONE' ? o.transportMode : null;
  if (!mode) return null;
  return {
    id: o.id as string, title: o.title as string, roomTypeId: ostr(o.roomTypeId), carBranchId: ostr(o.carBranchId),
    carCategory: ostr(o.carCategory), transportMode: mode, originCity: mode === 'NONE' ? null : ostr(o.originCity),
  };
}

export const PLAN_KEY = 'waylo_plan';
const TRANSPORTS: PlanTransport[] = ['FLIGHT', 'BUS', 'CAR', 'SELF'];
const str = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/** Stored text back to a plan; anything malformed is dropped field by field (null when there is no city). */
export function parsePlan(raw: string | null): PlanState | null {
  if (!raw) return null;
  let o: Record<string, unknown>;
  try { o = JSON.parse(raw); } catch { return null; }
  if (!o || typeof o !== 'object' || !str(o.city)) return null;
  const plan: PlanState = { city: o.city, adults: clampAdults(o.adults) };
  if (str(o.area) && o.area.length <= 80) plan.area = o.area;
  if (str(o.from) && ISO.test(o.from)) plan.from = o.from;
  const cap = parseMaxPrice(o.maxPrice as number | undefined);
  if (cap) plan.maxPrice = cap;
  const h = o.hotel as Record<string, unknown> | undefined;
  if (h && str(h.id) && str(h.name) && str(h.city)) plan.hotel = { id: h.id, name: h.name, city: h.city };
  if (str(o.checkIn) && str(o.checkOut) && ISO.test(o.checkIn) && ISO.test(o.checkOut) && o.checkOut > o.checkIn) {
    plan.checkIn = o.checkIn;
    plan.checkOut = o.checkOut;
  }
  if (TRANSPORTS.includes(o.transport as PlanTransport)) plan.transport = o.transport as PlanTransport;
  const og = o.origin as Record<string, unknown> | undefined;
  if (og && (og.mode === 'FLIGHT' || og.mode === 'BUS') && str(og.value) && str(og.text)) {
    plan.origin = { mode: og.mode, value: og.value, text: og.text, ...(str(og.dest) ? { dest: og.dest } : {}) };
  }
  const preset = parsePreset(o.curatedPackage);
  if (preset) plan.curatedPackage = preset;
  if (Number.isInteger(o.rooms) && (o.rooms as number) >= 1 && (o.rooms as number) <= Math.min(10, plan.adults)) plan.rooms = o.rooms as number;
  const ages = (v: unknown, lo: number, hi: number) => (Array.isArray(v) ? v.filter((a): a is number => Number.isInteger(a) && a >= lo && a <= hi) : []);
  const kids = ages(o.childAges, 2, 17).slice(0, Math.max(0, Math.min(8, 9 - plan.adults)));
  const babies = ages(o.infantAges, 0, 1).slice(0, plan.adults);
  if (kids.length) plan.childAges = kids;
  if (babies.length) plan.infantAges = babies;
  if (Number.isInteger(o.budget) && (o.budget as number) >= 1 && (o.budget as number) <= 10_000_000) plan.budget = o.budget as number;
  return plan;
}

/** The saved origin when it belongs to the chosen transport mode, otherwise null. */
export function savedOrigin(plan: PlanState | null | undefined, mode: PlanTransport | undefined): PlanOrigin | null {
  return plan?.origin && mode && plan.origin.mode === mode ? plan.origin : null;
}

export function loadPlan(): PlanState | null {
  if (typeof window === 'undefined') return null;
  return parsePlan(window.sessionStorage.getItem(PLAN_KEY));
}

export function savePlan(plan: PlanState): void {
  if (typeof window === 'undefined') return;
  window.sessionStorage.setItem(PLAN_KEY, JSON.stringify(plan));
}
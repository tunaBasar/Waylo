/**
 * Trip context of the browser tab (TRIP-CONTEXT-CONTRACT.md): the last search or stay fills the other search forms.
 * Places, dates and counts only. Import-free so node tests can load it; the React hook lives in use-trip-context.ts.
 */

export interface TripAirport { code: string; title: string }
export type TripSource = 'HOTEL' | 'FLIGHT' | 'BUS' | 'CAR';

export interface TripContext {
  city?: string;
  airport?: TripAirport;
  origin?: { city?: string; airport?: TripAirport };
  start?: string;
  end?: string;
  adults?: number;
  /** Flight party (FLIGHT-CHILDREN-CONTRACT 5): ages of the children (2-17, D119) and lap infants (0-1). */
  childAges?: number[];
  infantAges?: number[];
  source: TripSource;
  at: number;
}

/** What a writer knows. `end: null` removes a stored end (one-way flight). */
export interface TripPatch {
  city?: string;
  airport?: TripAirport;
  origin?: { city?: string; airport?: TripAirport };
  start?: string;
  end?: string | null;
  adults?: number;
  /** `null` or [] removes the list; absent keeps it; an invalid list removes it. */
  childAges?: number[] | null;
  infantAges?: number[] | null;
}

// Import-free t() default so node tests load the file as is (I18N-GLOSSARY: `t: TFn = trT` last).
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export const TRIP_CONTEXT_KEY = 'waylo.tripContext.v1';
export const TRIP_HINT_TEXT = 'Son aramanızdaki bilgilerle dolduruldu.';
export const TRIP_CLEAR_TEXT = 'Temizle';
export const TRIP_CLEAR_LABEL = 'Doldurulan bilgileri temizle';

const TR_MAP: Record<string, string> = { 'İ': 'i', 'I': 'i', 'ı': 'i', 'Ş': 's', 'ş': 's', 'Ğ': 'g', 'ğ': 'g', 'Ü': 'u', 'ü': 'u', 'Ö': 'o', 'ö': 'o', 'Ç': 'c', 'ç': 'c' };

/** Same folding as places.ts foldPlace: case and Turkish-letter insensitive. */
export function foldCity(text: string | null | undefined): string {
  if (!text) return '';
  return text.trim().replace(/[İIıŞşĞğÜüÖöÇç]/g, ch => TR_MAP[ch] ?? ch).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isIso = (v: unknown): v is string => typeof v === 'string' && ISO.test(v);
const sameCity = (a: string | undefined, b: string | undefined) => foldCity(a) === foldCity(b);
const sameAirport = (a: TripAirport | undefined, b: TripAirport | undefined) => (a?.code ?? '').toUpperCase() === (b?.code ?? '').toUpperCase();
const clean = (s: string | undefined) => (typeof s === 'string' && s.trim() ? s.trim() : undefined);
const cleanAirport = (a: TripAirport | undefined): TripAirport | undefined =>
  a && clean(a.code) ? { code: a.code.trim().toUpperCase(), title: clean(a.title) ?? a.code.trim().toUpperCase() } : undefined;

/** YYYY-MM-DD plus n days (UTC calendar arithmetic). */
export function addDaysIso(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** Today in Europe/Istanbul (fixed UTC+3). */
export function istanbulToday(now = Date.now()): string {
  return new Date(now + 3 * 3600_000).toISOString().slice(0, 10);
}

/**
 * Contract 2: a writer overwrites only the fields it knows. A new city without an airport drops the stored airport,
 * a new airport without a city drops the stored city. `source` and `at` are always set.
 */
export function mergeTrip(prev: TripContext | null, patch: TripPatch, source: TripSource, at: number): TripContext {
  const next: TripContext = { ...(prev ?? {}), source, at } as TripContext;
  const city = clean(patch.city);
  const airport = cleanAirport(patch.airport);
  if (city !== undefined) {
    if (!sameCity(city, prev?.city) && !airport) delete next.airport;
    next.city = city;
  }
  if (airport) {
    if (!sameAirport(airport, prev?.airport) && city === undefined) delete next.city;
    next.airport = airport;
  }
  if (patch.origin) {
    const oc = clean(patch.origin.city);
    const oa = cleanAirport(patch.origin.airport);
    const o = { ...(prev?.origin ?? {}) };
    if (oc !== undefined) { if (!sameCity(oc, o.city) && !oa) delete o.airport; o.city = oc; }
    if (oa) { if (!sameAirport(oa, o.airport) && oc === undefined) delete o.city; o.airport = oa; }
    if (o.city || o.airport) next.origin = o;
  }
  if (isIso(patch.start)) next.start = patch.start;
  if (patch.end === null) delete next.end;
  else if (isIso(patch.end)) next.end = patch.end;
  if (typeof patch.adults === 'number' && Number.isFinite(patch.adults) && patch.adults >= 1) next.adults = Math.floor(patch.adults);
  const ages = (key: 'childAges' | 'infantAges', lo: number, hi: number) => {
    const v = patch[key];
    if (v === undefined) return;
    if (Array.isArray(v) && v.length > 0 && v.length <= 9 && v.every(a => Number.isInteger(a) && a >= lo && a <= hi)) next[key] = [...v];
    else delete next[key];
  };
  ages('childAges', 2, 17);
  ages('infantAges', 0, 1);
  return next;
}

/** A stored value read back, or null when it is not a usable context. */
export function parseTrip(raw: string | null | undefined): TripContext | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<TripContext>;
    if (!v || typeof v !== 'object' || typeof v.at !== 'number' || !['HOTEL', 'FLIGHT', 'BUS', 'CAR'].includes(v.source as string)) return null;
    return mergeTrip(null, v as TripPatch, v.source as TripSource, v.at);
  } catch {
    return null;
  }
}

/** Contract 3 validity: past days dropped, end <= start drops end. */
export function validDates(ctx: Pick<TripContext, 'start' | 'end'>, today: string): { start?: string; end?: string } {
  const start = isIso(ctx.start) && ctx.start >= today ? ctx.start : undefined;
  let end = isIso(ctx.end) && ctx.end >= today ? ctx.end : undefined;
  if (start && end && end <= start) end = undefined;
  return { ...(start ? { start } : {}), ...(end ? { end } : {}) };
}

const clamp = (n: number | undefined, min: number, max: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : undefined;

/** The city of an airport title "Milas-Bodrum (BJV)" is not parsed: only the stored city counts. */
export interface HotelPrefill { city?: string; checkIn?: string; checkOut?: string; adults?: number; childrenAges?: number[] }

/** Hotel child ages (0-17) of a trip party: children first, then lap infants (PERSONA-FIXES 9.1). */
export function hotelChildAges(p: Pick<TripContext, 'childAges' | 'infantAges'> | null | undefined): number[] {
  return [...(p?.childAges ?? []), ...(p?.infantAges ?? [])];
}

/** The trip party of hotel child ages: 0-1 are lap infants, 2-17 children (empty lists drop the stored ones). */
export function tripAgesOfHotel(childrenAges: number[]): { childAges: number[]; infantAges: number[] } {
  return { childAges: childrenAges.filter(a => a >= 2), infantAges: childrenAges.filter(a => a < 2) };
}

/** Hotels: city, check-in/out (end missing: start + 1 night), adults 1..10, the children and infants of the trip. */
export function hotelPrefill(ctx: TripContext | null, today: string, maxAdults = 10): HotelPrefill {
  if (!ctx) return {};
  const d = validDates(ctx, today);
  const out: HotelPrefill = {};
  if (ctx.city) out.city = ctx.city;
  if (d.start) { out.checkIn = d.start; out.checkOut = d.end ?? addDaysIso(d.start, 1); }
  const a = clamp(ctx.adults, 1, maxAdults);
  if (a !== undefined) out.adults = a;
  const kids = hotelChildAges(ctx);
  if (kids.length > 0 && kids.length <= 10) out.childrenAges = kids;
  return out;
}

export interface AirportLike { iataCode: string; name: string; city: string }

/** The planner's resolution: the airports of exactly this city; exactly one is used, several or none leave it empty. */
export function singleAirport(list: AirportLike[] | null | undefined, city: string | undefined): TripAirport | undefined {
  const c = foldCity(city);
  if (!c || !list) return undefined;
  const hits = list.filter(a => foldCity(a.city) === c);
  return hits.length === 1 ? { code: hits[0].iataCode.toUpperCase(), title: `${hits[0].name} (${hits[0].iataCode.toUpperCase()})` } : undefined;
}

export interface FlightPrefill { to?: TripAirport; from?: TripAirport; date?: string; returnDate?: string; round: boolean; adults?: number; childAges?: number[]; infantAges?: number[] }

/** Flights: `toList`/`fromList` are the airport search results for the city (null when not looked up). */
export function flightPrefill(ctx: TripContext | null, today: string, toList: AirportLike[] | null, fromList: AirportLike[] | null, maxAdults = 9): FlightPrefill {
  if (!ctx) return { round: false };
  const d = validDates(ctx, today);
  const out: FlightPrefill = { round: false };
  const to = ctx.airport ?? singleAirport(toList, ctx.city);
  const from = ctx.origin?.airport ?? singleAirport(fromList, ctx.origin?.city);
  if (to) out.to = to;
  if (from && (!to || from.code !== to.code)) out.from = from;
  if (d.start) out.date = d.start;
  if (d.start && d.end) { out.returnDate = d.end; out.round = true; }
  const a = clamp(ctx.adults, 1, maxAdults);
  if (a !== undefined) out.adults = a;
  const n = a ?? 1;
  if (ctx.childAges && ctx.childAges.length > 0 && n + ctx.childAges.length <= 9) out.childAges = [...ctx.childAges];
  if (ctx.infantAges && ctx.infantAges.length > 0 && ctx.infantAges.length <= n) out.infantAges = [...ctx.infantAges];
  return out;
}

/**
 * Planner flight legs (FLIGHT-CHILDREN-CONTRACT 5): the trip's children and infants that fit the leg's adults
 * (adults + children <= 9, infants <= adults). Only non-empty lists are returned, so an adult-only trip gives {}.
 */
export function tripFlightAges(ctx: Pick<TripContext, 'childAges' | 'infantAges'> | null | undefined, adults: number): { childAges?: number[]; infantAges?: number[] } {
  const out: { childAges?: number[]; infantAges?: number[] } = {};
  const c = ctx?.childAges?.filter(a => Number.isInteger(a) && a >= 2 && a <= 17) ?? [];
  const i = ctx?.infantAges?.filter(a => Number.isInteger(a) && a >= 0 && a <= 1) ?? [];
  if (c.length > 0 && c.length === ctx?.childAges?.length && adults + c.length <= 9) out.childAges = [...c];
  if (i.length > 0 && i.length === ctx?.infantAges?.length && i.length <= adults) out.infantAges = [...i];
  return out;
}

/** The terminal city spelling equal to `city` (folded), or undefined. */
export function busCityMatch(busCities: string[] | null | undefined, city: string | undefined): string | undefined {
  const c = foldCity(city);
  return c && busCities ? busCities.find(b => foldCity(b) === c) : undefined;
}

export interface BusPrefill { to?: string; from?: string; date?: string; adults?: number }

/** Bus: `toCities`/`fromCities` are the terminal cities found for the stored places. */
export function busPrefill(ctx: TripContext | null, today: string, toCities: string[] | null, fromCities: string[] | null, maxAdults = 5): BusPrefill {
  if (!ctx) return {};
  const out: BusPrefill = {};
  const to = busCityMatch(toCities, ctx.city);
  const from = busCityMatch(fromCities, ctx.origin?.city);
  if (to) out.to = to;
  if (from && from !== to) out.from = from;
  const d = validDates(ctx, today);
  if (d.start) out.date = d.start;
  const a = clamp(ctx.adults, 1, maxAdults);
  if (a !== undefined) out.adults = a;
  return out;
}

export interface CarPrefill { city?: string; pickupDate?: string; pickupTime?: string; returnDate?: string; returnTime?: string }

/** Cars: pick-up on start 12:00, return on end 10:00 (planner carTimes); no end: start + the form's default days. */
export function carPrefill(ctx: TripContext | null, today: string, branchCities: string[] | null, defaultDays = 3): CarPrefill {
  if (!ctx) return {};
  const out: CarPrefill = {};
  const city = busCityMatch(branchCities, ctx.city);
  if (city) out.city = city;
  const d = validDates(ctx, today);
  if (d.start) {
    out.pickupDate = d.start; out.pickupTime = '12:00';
    out.returnDate = d.end ?? addDaysIso(d.start, defaultDays); out.returnTime = '10:00';
  }
  return out;
}

/** True when a prefill result carries at least one field. */
export const hasPrefill = (p: object) => Object.entries(p).some(([k, v]) => k !== 'round' && v !== undefined);

// ── Bus empty result (contract 5) ───────────────────────────────────────────

export type BusEmpty = { kind: 'route' } | { kind: 'date'; nearest: string | null } | { kind: 'unknown' };

/** Route vs date from the loaded low-fare strip; null or empty strip = unknown. Nearest: smallest distance, earlier wins a tie. */
export function busEmptyDecision(days: { date: string; minPrice: number | null }[] | null | undefined, date: string): BusEmpty {
  if (!days || days.length === 0) return { kind: 'unknown' };
  const priced = days.filter(d => d.minPrice !== null && d.date !== date).map(d => d.date);
  if (priced.length === 0) return { kind: 'route' };
  const dist = (x: string) => Math.abs(Date.parse(`${x}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`));
  const nearest = [...priced].sort((a, b) => dist(a) - dist(b) || a.localeCompare(b))[0] ?? null;
  return { kind: 'date', nearest };
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

/** "En yakın sefer: 19 Aralık Cuma". */
export function nearestBusText(iso: string, t: TFn = trT): string {
  const [y, mo, d] = iso.split('-').map(Number);
  const wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return t('En yakın sefer: {d} {m} {wd}', { d, m: t(MONTHS[mo - 1]), wd: t(WEEKDAYS[wd]) });
}

// ── Storage (sessionStorage of the tab) ─────────────────────────────────────

export function readTripContext(): TripContext | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseTrip(window.sessionStorage.getItem(TRIP_CONTEXT_KEY));
  } catch {
    return null;
  }
}

export function writeTripContext(patch: TripPatch, source: TripSource): TripContext | null {
  if (typeof window === 'undefined') return null;
  const next = mergeTrip(readTripContext(), patch, source, Date.now());
  try {
    window.sessionStorage.setItem(TRIP_CONTEXT_KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked: the forms keep their defaults
  }
  return next;
}

/**
 * i6-2: after a bus or a flight in the cart the car is picked up where and when the traveller arrives: the arrival day,
 * one hour after the arrival (full hour). city: only items that arrive there count (folded), none given = any.
 * arriveAt is the local time of the place ("2027-02-01T09:00"); null when no item carries an arrival.
 */
export function arrivalPickup(items: readonly { vertical: string; when?: { arriveAt?: string | null; to?: string } | null }[],
  city?: string | null): { date: string; time: string } | null {
  const f = (s: string) => s.toLocaleLowerCase('tr').replace(/[^a-zçğıöşü0-9]/g, '');
  const hits = items.filter(i => (i.vertical === 'BUS' || i.vertical === 'FLIGHT') && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(i.when?.arriveAt ?? '')
    && (!city || !i.when?.to || f(i.when.to).includes(f(city)) || f(city).includes(f(i.when.to))))
    .map(i => (i.when!.arriveAt as string).slice(0, 16)).sort();
  if (!hits.length) return null;
  const a = hits[0];
  const d = new Date(`${a.slice(0, 10)}T00:00:00Z`);
  let h = Number(a.slice(11, 13)) + 1 + (Number(a.slice(14, 16)) > 0 ? 1 : 0);
  if (h >= 24) { d.setUTCDate(d.getUTCDate() + 1); h -= 24; }
  return { date: d.toISOString().slice(0, 10), time: `${String(h).padStart(2, '0')}:00` };
}

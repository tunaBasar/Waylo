/**
 * Trip context (TRIP-CONTEXT-CONTRACT): the last search or stay, used to prefill the other search forms.
 * Pure, no I/O. Places, dates and counts only: never names, e-mails, identity data or prices.
 */

import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;
import { addDays, isoDate, parseIsoDate } from '@/features/dates';
import { fold } from '@/features/places/fold';

export interface TripAirport { code: string; title: string }
export type TripSource = 'HOTEL' | 'FLIGHT' | 'BUS' | 'CAR';

export interface Trip {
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

/** What a writer knows. `null` removes the field (a one-way flight search removes `end`); absent keeps it. */
export interface TripWrite {
  source: TripSource;
  city?: string | null;
  airport?: TripAirport | null;
  origin?: { city?: string | null; airport?: TripAirport | null };
  start?: string | null;
  end?: string | null;
  adults?: number | null;
  /** `null` or [] removes the list; absent keeps it. */
  childAges?: number[] | null;
  infantAges?: number[] | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const sameCity = (a: string | undefined, b: string | undefined) => !!a && !!b && fold(a) === fold(b);
const cleanText = (v: string | null | undefined) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const cleanAirport = (a: TripAirport | null | undefined) => (a && a.code.trim() ? { code: a.code.trim(), title: a.title.trim() || a.code.trim() } : undefined);

/** One place pair (city + airport) merged by the contract rule: a new city without an airport drops the old airport and the other way round. */
function mergePlace(
  cur: { city?: string; airport?: TripAirport },
  city: string | null | undefined,
  airport: TripAirport | null | undefined,
): { city?: string; airport?: TripAirport } {
  const next = { ...cur };
  if (city !== undefined) {
    const c = cleanText(city);
    if (c) {
      if (airport === undefined && !sameCity(c, cur.city)) delete next.airport;
      next.city = c;
    } else delete next.city;
  }
  if (airport !== undefined) {
    const a = cleanAirport(airport);
    if (a) {
      if (city === undefined && cur.airport?.code.toUpperCase() !== a.code.toUpperCase()) delete next.city;
      next.airport = a;
    } else delete next.airport;
  }
  if (!next.city) delete next.city;
  if (!next.airport) delete next.airport;
  return next;
}

/** Contract section 2: a writer overwrites only what it knows, `source` and `at` are always set. */
export function mergeTrip(cur: Trip | null, w: TripWrite, now: number): Trip {
  const dest = mergePlace({ city: cur?.city, airport: cur?.airport }, w.city, w.airport);
  const origin = w.origin ? mergePlace({ ...cur?.origin }, w.origin.city, w.origin.airport) : { ...cur?.origin };
  const next: Trip = { source: w.source, at: now };
  if (dest.city) next.city = dest.city;
  if (dest.airport) next.airport = dest.airport;
  if (origin.city || origin.airport) next.origin = origin;
  const date = (v: string | null | undefined, old: string | undefined) => (v === undefined ? old : v && ISO.test(v) ? v : undefined);
  const start = date(w.start, cur?.start);
  const end = date(w.end, cur?.end);
  if (start) next.start = start;
  if (end) next.end = end;
  const adults = w.adults === undefined ? cur?.adults : w.adults && Number.isInteger(w.adults) && w.adults > 0 ? w.adults : undefined;
  if (adults) next.adults = adults;
  const ages = (v: number[] | null | undefined, old: number[] | undefined, lo: number, hi: number) => {
    const list = v === undefined ? old : v ?? undefined;
    return list && list.length > 0 && list.every((a) => Number.isInteger(a) && a >= lo && a <= hi) ? [...list] : undefined;
  };
  const childAges = ages(w.childAges, cur?.childAges, 2, 17);
  const infantAges = ages(w.infantAges, cur?.infantAges, 0, 1);
  if (childAges) next.childAges = childAges;
  if (infantAges) next.infantAges = infantAges;
  return next;
}

/** Contract section 3 validity: dates before today (Istanbul ISO) are dropped, end <= start drops end. */
export function validDates(t: Pick<Trip, 'start' | 'end'>, todayIso: string): { start?: string; end?: string } {
  const start = t.start && parseIsoDate(t.start) && t.start >= todayIso ? t.start : undefined;
  let end = t.end && parseIsoDate(t.end) && t.end >= todayIso ? t.end : undefined;
  if (end && start && end <= start) end = undefined;
  return { ...(start ? { start } : {}), ...(end ? { end } : {}) };
}

export const clampCount = (n: number | undefined, min: number, max: number): number | undefined =>
  (n === undefined || !Number.isFinite(n) ? undefined : Math.min(max, Math.max(min, Math.round(n))));

const plusDays = (iso: string, n: number): string | undefined => {
  const d = parseIsoDate(iso);
  return d ? isoDate(addDays(d, n)) : undefined;
};

export interface HotelPrefill { city?: string; checkIn?: string; checkOut?: string; adults?: number }

/** Hotels: city, check-in/out = start/end (no end: one night), adults clamped to one room. */
export function hotelPrefill(t: Trip | null, todayIso: string, maxAdults: number): HotelPrefill {
  if (!t) return {};
  const { start, end } = validDates(t, todayIso);
  const out: HotelPrefill = {};
  if (t.city) out.city = t.city;
  if (start) { out.checkIn = start; out.checkOut = end ?? plusDays(start, 1); }
  const adults = clampCount(t.adults, 1, maxAdults);
  if (adults) out.adults = adults;
  return out;
}

export interface FlightPrefill {
  /** Known airport; when absent, `toCity` is resolved with the planner's airport resolution. */
  to?: TripAirport; toCity?: string;
  from?: TripAirport; fromCity?: string;
  date?: string; returnDate?: string;
  mode?: 'oneway' | 'round';
  adults?: number;
  childAges?: number[];
  infantAges?: number[];
}

/** Flights: to = airport (else city to resolve), from = origin airport (else origin city), round trip only with an end. */
export function flightPrefill(t: Trip | null, todayIso: string, maxAdults: number): FlightPrefill {
  if (!t) return {};
  const { start, end } = validDates(t, todayIso);
  const out: FlightPrefill = {};
  if (t.airport) out.to = t.airport; else if (t.city) out.toCity = t.city;
  if (t.origin?.airport) out.from = t.origin.airport; else if (t.origin?.city) out.fromCity = t.origin.city;
  if (start) {
    out.date = start;
    if (end) { out.returnDate = end; out.mode = 'round'; } else out.mode = 'oneway';
  }
  const adults = clampCount(t.adults, 1, maxAdults);
  if (adults) out.adults = adults;
  const a = adults ?? 1;
  if (t.childAges && t.childAges.length > 0 && a + t.childAges.length <= 9) out.childAges = [...t.childAges];
  if (t.infantAges && t.infantAges.length > 0 && t.infantAges.length <= a) out.infantAges = [...t.infantAges];
  return out;
}

/**
 * Planner flight legs (FLIGHT-CHILDREN-CONTRACT 5): the trip's children and infants that fit the leg's adults
 * (adults + children <= 9, infants <= adults). Only non-empty lists are returned, so an adult-only trip gives {}.
 */
export function tripFlightAges(t: Pick<Trip, 'childAges' | 'infantAges'> | null | undefined, adults: number): { childAges?: number[]; infantAges?: number[] } {
  const out: { childAges?: number[]; infantAges?: number[] } = {};
  const c = t?.childAges?.filter((a) => Number.isInteger(a) && a >= 2 && a <= 17) ?? [];
  const i = t?.infantAges?.filter((a) => Number.isInteger(a) && a >= 0 && a <= 1) ?? [];
  if (c.length > 0 && c.length === t?.childAges?.length && adults + c.length <= 9) out.childAges = [...c];
  if (i.length > 0 && i.length === t?.infantAges?.length && i.length <= adults) out.infantAges = [...i];
  return out;
}

/** Exactly one airport: use it. Several or none: leave the field empty. */
export function singleAirport<T>(list: T[] | null | undefined): T | null {
  return list && list.length === 1 ? list[0] : null;
}

export interface BusPrefill { toCity?: string; fromCity?: string; date?: string }

/** Bus: cities to check against the terminal cities (see busCityMatch), date = start. */
export function busPrefill(t: Trip | null, todayIso: string): BusPrefill {
  if (!t) return {};
  const { start } = validDates(t, todayIso);
  return { ...(t.city ? { toCity: t.city } : {}), ...(t.origin?.city ? { fromCity: t.origin.city } : {}), ...(start ? { date: start } : {}) };
}

/** The terminal city spelling equal to `city` (case and Turkish-letter insensitive), or null. */
export function busCityMatch(terminals: { city: string }[], city: string | undefined): string | null {
  const c = city ? fold(city) : '';
  return (c && terminals.find((x) => fold(x.city) === c)?.city) || null;
}

export interface CarPrefill { city?: string; pickupAt?: Date; returnAt?: Date }

/**
 * Cars: pick-up city when the branches know it; pick-up 12:00 on start, return 10:00 on end (the planner's carTimes);
 * no end: the form's one-day length. A pick-up inside the lead time drops both times.
 */
export function carPrefill(t: Trip | null, now: Date, todayIso: string, branchCities: { city: string }[], leadMs: number): CarPrefill {
  if (!t) return {};
  const out: CarPrefill = {};
  const city = busCityMatch(branchCities, t.city);
  if (city) out.city = city;
  const { start, end } = validDates(t, todayIso);
  const a = start ? parseIsoDate(start) : null;
  if (a) {
    const pickupAt = new Date(a.getFullYear(), a.getMonth(), a.getDate(), 12, 0);
    const b = end ? parseIsoDate(end) : null;
    const returnAt = b ? new Date(b.getFullYear(), b.getMonth(), b.getDate(), 10, 0) : addDays(pickupAt, 1);
    if (pickupAt.getTime() >= now.getTime() + leadMs && returnAt.getTime() > pickupAt.getTime()) { out.pickupAt = pickupAt; out.returnAt = returnAt; }
  }
  return out;
}

export const hasPrefill = (p: object): boolean => Object.values(p).some((v) => v !== undefined);

/** Contract section 4 copy. */
export const TRIP_HINT_TEXT = t('Son aramanızdaki bilgilerle dolduruldu.');
export const TRIP_CLEAR_TEXT = t('Temizle');
export const TRIP_CLEAR_LABEL = t('Doldurulan bilgileri temizle');

/* ---------- Bus empty result (contract section 5, D108) ---------- */

export const BUS_NO_ROUTE_TEXT = t('Bu güzergahta otobüs seferi bulunmuyor. Uçak ya da araç kiralama seçeneklerine bakın.');
export const BUS_NO_DATE_TEXT = t('Bu tarihte otobüs yok.');

export type BusEmpty = { kind: 'ROUTE' } | { kind: 'DATE'; nearest: string | null } | { kind: 'UNKNOWN' };

/** ROUTE: the loaded strip has no priced day. DATE: other days are priced (nearest one, ties go to the earlier day). UNKNOWN: no strip. */
export function busEmptyDecision(days: { date: string; minPrice: number | null }[] | null | undefined, date: string): BusEmpty {
  if (!days || days.length === 0) return { kind: 'UNKNOWN' };
  const priced = days.filter((d) => d.minPrice !== null && d.date !== date && parseIsoDate(d.date));
  if (priced.length === 0) return days.some((d) => d.minPrice !== null) ? { kind: 'DATE', nearest: null } : { kind: 'ROUTE' };
  const base = parseIsoDate(date)?.getTime() ?? 0;
  const dist = (iso: string) => Math.abs((parseIsoDate(iso)?.getTime() ?? 0) - base);
  const nearest = [...priced].sort((x, y) => dist(x.date) - dist(y.date) || x.date.localeCompare(y.date))[0];
  return { kind: 'DATE', nearest: nearest.date };
}

// Turkish source keys, translated where shown.
const MONTHS = [t('Ocak'), t('Şubat'), t('Mart'), t('Nisan'), t('Mayıs'), t('Haziran'), t('Temmuz'), t('Ağustos'), t('Eylül'), t('Ekim'), t('Kasım'), t('Aralık')];
const WEEKDAYS = [t('Pazar'), t('Pazartesi'), t('Salı'), t('Çarşamba'), t('Perşembe'), t('Cuma'), t('Cumartesi')];

/** "En yakın sefer: 19 Aralık Cuma". */
export function nearestBusText(iso: string, t: TFn = trT): string {
  const d = parseIsoDate(iso);
  return t('En yakın sefer: {date}', { date: d ? `${d.getDate()} ${t(MONTHS[d.getMonth()])} ${t(WEEKDAYS[d.getDay()])}` : iso });
}

/**
 * i6-2: after a bus or a flight in the cart the car is picked up where and when the traveller arrives: the arrival day,
 * one hour after the arrival (full hour). city: only items that arrive there count (folded), none given = any.
 * arriveAt is the local time of the place ("2027-02-01T09:00"); null when no item carries an arrival.
 */
export function arrivalPickup(items: readonly { vertical: string; when?: { arriveAt?: string | null; to?: string } | null }[],
  city?: string | null): { date: string; time: string } | null {
  const f = (s: string) => s.toLocaleLowerCase('tr').replace(/[^a-zçğıöşü0-9]/g, '');
  const hits = items.filter((i) => (i.vertical === 'BUS' || i.vertical === 'FLIGHT') && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(i.when?.arriveAt ?? '')
    && (!city || !i.when?.to || f(i.when.to).includes(f(city)) || f(city).includes(f(i.when.to))))
    .map((i) => (i.when!.arriveAt as string).slice(0, 16)).sort();
  if (!hits.length) return null;
  const a = hits[0];
  const d = new Date(`${a.slice(0, 10)}T00:00:00Z`);
  let h = Number(a.slice(11, 13)) + 1 + (Number(a.slice(14, 16)) > 0 ? 1 : 0);
  if (h >= 24) { d.setUTCDate(d.getUTCDate() + 1); h -= 24; }
  return { date: d.toISOString().slice(0, 10), time: `${String(h).padStart(2, '0')}:00` };
}

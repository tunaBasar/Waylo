/**
 * NEXT-TRIP-CONTRACT (D117) section 2: the next trip of a customer and its texts. Pure, no imports
 * (node:test loads this file through a TS transpile). Same rules as mobile/src/features/orders/nextTrip.ts.
 *
 * Times are compared as Istanbul wall clock: Turkey keeps UTC+3 all year, so an instant is shifted by 3 h and
 * the LocalDateTime / LocalDate values of the API (already Istanbul local) are read as they are.
 * DECISIONS-3112-CONTRACT 9.3: text functions take `t` last; the inline default keeps the Turkish output.
 */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);
const t: TFn = trT;

export interface NextTripItem {
  id?: string;
  vertical?: string | null;
  description?: string | null;
  cancelOutcome?: string | null;
  checkIn?: string | null;
  checkOut?: string | null;
  pickupAt?: string | null;
  returnAt?: string | null;
  flight?: {
    flightNumber?: string | null;
    departureAt?: string | null;
    arrivalAt?: string | null;
    /** i6: the departure airport's own hour, no zone */
    departureLocal?: string | null;
    segments?: { departureAirport?: string | null; arrivalAirport?: string | null }[] | null;
  } | null;
}

export interface NextTripOrder {
  id: string;
  status: string;
  items?: NextTripItem[] | null;
}

export type TripVertical = 'FLIGHT' | 'HOTEL' | 'BUS' | 'CAR' | 'OTHER';

export interface NextTrip<O extends NextTripOrder = NextTripOrder> {
  order: O;
  item: NextTripItem;
  vertical: TripVertical;
  /** Istanbul wall clock ms (epoch ms of the local time read as UTC). */
  start: number;
  end: number;
}

export const NEXT_TRIP_TITLE = t('Yaklaşan yolculuğunuz');

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ISTANBUL_OFFSET = 3 * HOUR;
/** Hotel check-in is ordered at 14:00 Istanbul (never shown as a time). */
const HOTEL_CHECK_IN_HOUR = 14;

const MONTHS = [t('Ocak'), t('Şubat'), t('Mart'), t('Nisan'), t('Mayıs'), t('Haziran'), t('Temmuz'), t('Ağustos'), t('Eylül'), t('Ekim'), t('Kasım'), t('Aralık')];
const WEEKDAYS = [t('Pazar'), t('Pazartesi'), t('Salı'), t('Çarşamba'), t('Perşembe'), t('Cuma'), t('Cumartesi')];

/** Instant with a zone ("...Z" or "+03:00") to Istanbul wall clock ms; null when unreadable. */
function instantWall(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t + ISTANBUL_OFFSET;
}

/** Istanbul LocalDateTime ("2026-12-24T22:00:00") to wall clock ms. */
function localWall(value: string | null | undefined): number | null {
  const m = value ? /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(value) : null;
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
}

function verticalOf(item: NextTripItem): TripVertical {
  const v = (item.vertical ?? '').toUpperCase();
  return v === 'FLIGHT' || v === 'HOTEL' || v === 'BUS' || v === 'CAR' ? v : 'OTHER';
}

/** Start and end of an item (section 1 and 2); null when the item has no start. */
export function itemSpan(item: NextTripItem): { start: number; end: number } | null {
  const vertical = verticalOf(item);
  if (vertical === 'HOTEL') {
    const inDay = localWall(item.checkIn);
    if (inDay === null) return null;
    const outDay = localWall(item.checkOut);
    // the stay has ended once the check-out day is over
    return { start: inDay + HOTEL_CHECK_IN_HOUR * HOUR, end: (outDay ?? inDay) + DAY };
  }
  if (vertical === 'FLIGHT') {
    const dep = instantWall(item.flight?.departureAt);
    if (dep === null) return null;
    return { start: dep, end: instantWall(item.flight?.arrivalAt) ?? dep };
  }
  const pickup = localWall(item.pickupAt);
  if (pickup === null) return null;
  return { start: pickup, end: localWall(item.returnAt) ?? pickup };
}

/**
 * Among CONFIRMED orders (own or shared, some items may be cancelled) the item that starts soonest and has not ended.
 * Cancelled items never count. Null when there is none.
 */
export function nextTrip<O extends NextTripOrder>(orders: readonly O[] | null | undefined, now: Date): NextTrip<O> | null {
  const nowWall = now.getTime() + ISTANBUL_OFFSET;
  let best: NextTrip<O> | null = null;
  for (const order of orders ?? []) {
    if (order.status !== 'CONFIRMED') continue;
    for (const item of order.items ?? []) {
      if (item.cancelOutcome) continue;
      const span = itemSpan(item);
      if (!span || span.end <= nowWall) continue;
      if (!best || span.start < best.start) best = { order, item, vertical: verticalOf(item), start: span.start, end: span.end };
    }
  }
  return best;
}

/** "Bugün", "Yarın", "3 gün sonra" by Istanbul calendar days; "Devam ediyor" once started. */
export function tripCountdown(trip: Pick<NextTrip, 'start' | 'end'>, now: Date, t: TFn = trT): string {
  const nowWall = now.getTime() + ISTANBUL_OFFSET;
  if (trip.start <= nowWall) return t('Devam ediyor');
  const days = Math.floor(trip.start / DAY) - Math.floor(nowWall / DAY);
  if (days <= 0) return t('Bugün');
  if (days === 1) return t('Yarın');
  return t('{count} gün sonra', { count: days });
}

/** Title from the fields the item has: flight route and number, hotel name, bus and car description. */
export function tripTitle(item: NextTripItem): string {
  const description = (item.description ?? '').trim();
  const vertical = verticalOf(item);
  if (vertical === 'FLIGHT') {
    const segments = (item.flight?.segments ?? []).filter(s => s && s.departureAirport && s.arrivalAirport);
    const number = item.flight?.flightNumber?.trim();
    if (segments.length > 0) {
      const route = `${segments[0].departureAirport} → ${segments[segments.length - 1].arrivalAirport}`;
      return number ? `${route} · ${number}` : route;
    }
    return description;
  }
  if (vertical === 'HOTEL') {
    // "Otel · Oda tipi · 27.11.2026-29.11.2026, 2 gece, 1 oda": the hotel name is the first part when there is one
    const parts = description.split(' · ');
    if (parts.length > 1 && !/^\d/.test(parts[0])) return parts[0].trim();
    return description;
  }
  return description;
}

function dayMonth(wall: number, t: TFn): string {
  const d = new Date(wall);
  return t('{day} {month}', { day: d.getUTCDate(), month: t(MONTHS[d.getUTCMonth()]) });
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** "9 Ocak Cuma, 06:30"; hotels "9-11 Ocak, 2 gece" (or "30 Ocak-2 Şubat, 3 gece"). */
export function tripDateLine(trip: Pick<NextTrip, 'item' | 'vertical' | 'start'>, t: TFn = trT): string {
  if (trip.vertical === 'HOTEL') {
    const inDay = localWall(trip.item.checkIn);
    const outDay = localWall(trip.item.checkOut);
    if (inDay === null) return '';
    const a = new Date(inDay);
    if (outDay === null || outDay <= inDay) return t('{date} {weekday}', { date: dayMonth(inDay, t), weekday: t(WEEKDAYS[a.getUTCDay()]) });
    const b = new Date(outDay);
    const nights = Math.round((outDay - inDay) / DAY);
    const range = a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear()
      ? `${a.getUTCDate()}-${dayMonth(outDay, t)}`
      : `${dayMonth(inDay, t)}-${dayMonth(outDay, t)}`;
    return t('{range}, {count} gece', { range, count: nights });
  }
  // hog 01.01: a flight shows the departure airport's own hour (Köln 03:05), the countdown stays on the instant
  const local = trip.vertical === 'FLIGHT' ? localWall(trip.item.flight?.departureLocal) : null;
  const at = local ?? trip.start;
  const d = new Date(at);
  return t('{date} {weekday}, {time}', { date: dayMonth(at, t), weekday: t(WEEKDAYS[d.getUTCDay()]), time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` });
}

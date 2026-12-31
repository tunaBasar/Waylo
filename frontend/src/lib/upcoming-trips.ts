/** Home block "Yaklaşan yolculukların": orders that still matter (UX-FIXES-CONTRACT section 2). Pure, no imports. */
import { dayMonthYearText } from './short-date';

export interface TripOrderItem {
  vertical?: string;
  description?: string | null;
  pickupAt?: string | null;
  returnAt?: string | null;
  /** NEXT-TRIP-CONTRACT 1: hotel stay dates (yyyy-MM-dd), null for other verticals. */
  checkIn?: string | null;
  checkOut?: string | null;
  cancelOutcome?: string | null;
  flight?: {
    departureAt?: string | null; arrivalAt?: string | null; flightNumber?: string | null;
    segments?: { departureAirport?: string | null; arrivalAirport?: string | null }[] | null;
  } | null;
}

export interface TripOrder {
  id: string;
  status: string;
  currency: string;
  totalAmount: number;
  createdAt: string;
  holdExpiresAt?: string | null;
  items?: TripOrderItem[];
}

export interface UpcomingTrip {
  id: string;
  status: string;
  /** "Onaylandı" or "Ödeme bekliyor". */
  statusLabel: string;
  /** yyyy-MM-dd of the first item. */
  startDate: string;
  /** "dd.MM.yyyy" or "dd.MM.yyyy - dd.MM.yyyy". */
  dateText: string;
  /** Item summary, e.g. "Waylo Boutique Antalya, 3 gece, 1 oda +1". */
  summary: string;
  currency: string;
  totalAmount: number;
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;
const HOTEL_RANGE = /^(\d{4}-\d{2}-\d{2})-(\d{4}-\d{2}-\d{2})(?:\s*,\s*)?/;

/** Today in Istanbul as yyyy-MM-dd. */
export function istanbulToday(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const day = (iso: string | null | undefined): string | null => {
  const m = iso ? ISO_DAY.exec(iso) : null;
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};

/** First and last day of an item: flight, car and hotel (leading ISO range of the description). */
export function itemDays(item: TripOrderItem): { start: string | null; end: string | null } {
  const flightStart = day(item.flight?.departureAt);
  if (flightStart) return { start: flightStart, end: day(item.flight?.arrivalAt) };
  const pickup = day(item.pickupAt);
  if (pickup) return { start: pickup, end: day(item.returnAt) };
  const range = item.description ? HOTEL_RANGE.exec(item.description) : null;
  if (range) return { start: range[1], end: range[2] };
  return { start: null, end: null };
}

export function ddMMyyyy(iso: string, locale = 'tr-TR'): string {
  return ISO_DAY.exec(iso) ? dayMonthYearText(iso, locale) : iso;
}

/** Description without the leading ISO range ("2026-12-01-2026-12-04, 3 gece, 1 oda" -> "3 gece, 1 oda"). */
function cleanDescription(text: string | null | undefined): string {
  return (text ?? '').replace(HOTEL_RANGE, '').trim();
}

function summaryOf(items: TripOrderItem[]): string {
  if (items.length === 0) return '';
  const first = cleanDescription(items[0].description);
  return items.length > 1 ? `${first} +${items.length - 1}` : first;
}

/**
 * CONFIRMED orders, or PENDING orders with a valid hold, whose first item starts today (Istanbul) or later,
 * soonest first, at most `limit`. Cancelled, expired and past orders never appear.
 */
export function upcomingTrips(orders: TripOrder[], now: Date = new Date(), limit = 3, locale = 'tr-TR'): UpcomingTrip[] {
  const today = istanbulToday(now);
  const trips: UpcomingTrip[] = [];
  for (const o of orders) {
    const pendingValid = o.status === 'PENDING' && !!o.holdExpiresAt && new Date(o.holdExpiresAt).getTime() > now.getTime();
    if (o.status !== 'CONFIRMED' && !pendingValid) continue;
    const items = o.items ?? [];
    const starts = items.map(itemDays);
    const firstStart = starts.map(s => s.start).filter((s): s is string => !!s).sort()[0];
    if (!firstStart || firstStart < today) continue;
    const lastEnd = starts.map(s => s.end ?? s.start).filter((s): s is string => !!s).sort().slice(-1)[0] ?? firstStart;
    trips.push({
      id: o.id,
      status: o.status,
      statusLabel: o.status === 'CONFIRMED' ? 'Onaylandı' : 'Ödeme bekliyor',
      startDate: firstStart,
      dateText: lastEnd !== firstStart ? `${ddMMyyyy(firstStart, locale)} - ${ddMMyyyy(lastEnd, locale)}` : ddMMyyyy(firstStart, locale),
      summary: summaryOf(items),
      currency: o.currency,
      totalAmount: o.totalAmount,
    });
  }
  trips.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id));
  return trips.slice(0, limit);
}

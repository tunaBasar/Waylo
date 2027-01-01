/**
 * Trip plan timeline (PHOTO-LED-DESIGN-CONTRACT 2.3, 5.3, 6.4): cart items -> days -> rows sorted by time.
 * Web port of mobile/src/features/plan/timeline.ts. Pure; relative imports only so node tests can load it.
 * The total uses the cart's own service-fee helpers, so it equals the cart total before points and promo codes.
 */
import type { CartItem } from './cart';
import { cartItemDisplay } from './cart-display';
import { cartFlightLegs, serviceFeeTotal } from './service-fee';

// Import-free t() default so node tests load the file as is (I18N-GLOSSARY: `t: TFn = trT` last).
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** A cart item; `when` is optional (old items without it still work). */
export type TripItem = CartItem;

/** Istanbul local 'YYYY-MM-DDTHH:mm' of a server time: zoned times shift to +03:00, local times are cut. Null when unreadable. */
export function istanbulLocal(iso: string | null | undefined): string | null {
  if (!iso) return null;
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(iso)) return /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(iso) ? iso.slice(0, 16).replace(' ', 'T') : null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : new Date(t + 3 * 3600_000).toISOString().slice(0, 16);
}

/** The `when` of a flight or bus cart item; undefined when the departure is unreadable. */
export function cartWhen(departAt: string | null | undefined, arriveAt: string | null | undefined, from: string | null | undefined, to: string | null | undefined,
  zones?: { departZone?: string | null; arriveZone?: string | null; fromName?: string | null; toName?: string | null }): CartItem['when'] {
  const d = istanbulLocal(departAt);
  if (!d) return undefined;
  const w: NonNullable<CartItem['when']> = { departAt: d, arriveAt: istanbulLocal(arriveAt), from: (from ?? '').trim(), to: (to ?? '').trim() };
  if (zones?.departZone) w.departZone = zones.departZone;
  if (zones?.arriveZone) w.arriveZone = zones.arriveZone;
  if (zones?.fromName) w.fromName = zones.fromName;
  if (zones?.toName) w.toName = zones.toName;
  return w;
}

export type RowKind = 'FLIGHT' | 'BUS' | 'CAR_PICKUP' | 'CAR_RETURN' | 'CHECK_IN' | 'CHECK_OUT';
export type RowGroup = 'HOTEL' | 'TRANSPORT';

export interface TimelineRow {
  key: string;
  itemId: string;
  kind: RowKind;
  group: RowGroup;
  title: string;
  subtitle: string | null;
  /** "08:45", null when the item has no time. */
  time: string | null;
  /** True when the time is a default (hotel without its own check-in/out times). */
  defaultTime: boolean;
}

export interface TimelineDay { date: string; index: number; label: string; rows: TimelineRow[]; free: boolean }
export interface BudgetLine { itemId: string; vertical: CartItem['vertical']; title: string; amount: number | null; currency: string | null }

export interface Timeline {
  days: TimelineDay[];
  /** Rows of items without a date. */
  undated: TimelineRow[];
  partySize: number | null;
  /** The whole party, "2 yetişkin, 1 çocuk, 1 bebek" (PERSONA-FIXES 8.3), set by the page when it knows the ages. */
  partyText?: string | null;
  /** "20-22 Aralık", null without days. */
  dateRange: string | null;
  nights: number | null;
  dayCount: number;
  budget: BudgetLine[];
  /** Flight service fee in the total (same rule as the cart), 0 when none. */
  serviceFee: number;
  total: { amount: number; currency: string } | null;
}

export interface TimelineOptions {
  adults?: number | null;
  /** Hotel's own times ("15:00"); defaults 14:00 / 12:00 otherwise. */
  hotelTimes?: { checkIn?: string | null; checkOut?: string | null } | null;
  /** Flight service fee per passenger-leg (effectiveFee); added to the total exactly as the cart does. */
  feePerPassenger?: number;
}

export const DEFAULT_CHECK_IN = '14:00';
export const DEFAULT_CHECK_OUT = '12:00';
export const FREE_DAY_TEXT = 'Serbest gün';
export const FEE_INCLUDED_TEXT = 'Hizmet bedeli dahil';

const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const pad = (n: number) => String(n).padStart(2, '0');
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

const toDate = (iso: string): Date | null => { const m = ISO.exec(iso); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (iso: string, n: number) => { const d = toDate(iso)!; return toIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
const validTime = (t: string | null | undefined): string | null => (t && /^\d{2}:\d{2}$/.test(t) ? t : null);
/** "2026-12-20T08:45" (seconds and zone ignored) as a local date, null otherwise. */
const parseLocal = (v: string | null | undefined): Date | null => {
  const m = v ? LOCAL.exec(v) : null;
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
};

/** "Pazar, 20 Aralık" */
export function dayLabel(iso: string, t: TFn = trT): string {
  const d = toDate(iso);
  return d ? `${t(WEEKDAYS[d.getDay()])}, ${d.getDate()} ${t(MONTHS_TR[d.getMonth()])}` : iso;
}

/** "20-22 Aralık", "29 Kasım - 2 Aralık", "30 Aralık 2026 - 2 Ocak 2027" across years, "20 Aralık" for one day. */
export function dateRangeText(from: string, to: string, t: TFn = trT): string {
  const a = toDate(from); const b = toDate(to);
  const MONTHS = MONTHS_TR.map(m => t(m));
  if (!a || !b) return `${from} - ${to}`;
  if (from === to) return `${a.getDate()} ${MONTHS[a.getMonth()]}`;
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()} - ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${MONTHS[a.getMonth()]} - ${b.getDate()} ${MONTHS[b.getMonth()]}`;
  return `${a.getDate()}-${b.getDate()} ${MONTHS[b.getMonth()]}`;
}

/** "1 sa 20 dk", "45 dk", "2 sa"; null when not computable. */
export function durationText(departAt: string, arriveAt: string | null | undefined, t: TFn = trT): string | null {
  const a = parseLocal(departAt); const b = parseLocal(arriveAt);
  if (!a || !b) return null;
  const min = Math.round((b.getTime() - a.getTime()) / 60_000);
  if (min <= 0) return null;
  const h = Math.floor(min / 60); const m = min % 60;
  return h && m ? t('{hours} sa {minutes} dk', { hours: h, minutes: m }) : h ? t('{hours} sa', { hours: h }) : t('{minutes} dk', { minutes: m });
}

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
/** Web flight label "PC2036 IST -> AYT, 2 yolcu": number and route. */
const flightLabel = (label: string) => {
  const m = /^(\S+)\s+(\S+)\s*(?:->|→)\s*([^,]+)/.exec(label.trim());
  return m ? { code: m[1], route: `${m[2]} → ${m[3].trim()}` } : { code: /^(\S+)\s/.exec(label)?.[1] ?? null, route: null };
};
/** Web bus label "İstanbul - Antalya koltuk 3, 4": the route. */
const busRoute = (label: string): string | null => {
  const m = /^(.+?) - (.+?) koltuk/.exec(label);
  return m && m[1].trim() && m[2].trim() ? `${m[1].trim()} → ${m[2].trim()}` : null;
};

interface Placed { date: string | null; sortTime: string; row: TimelineRow }

function rowsOf(i: TripItem, opts: TimelineOptions, t: TFn): Placed[] {
  const view = cartItemDisplay(i, t);
  const base = { itemId: i.id, defaultTime: false };
  if (i.vertical === 'HOTEL') {
    const stay = i.stay ?? (() => { const m = /(\d{4}-\d{2}-\d{2})\s*-\s*(\d{4}-\d{2}-\d{2})/.exec(i.label); return m ? { checkIn: m[1], checkOut: m[2] } : null; })();
    const name = view.title;
    const cin = validTime(opts.hotelTimes?.checkIn); const cout = validTime(opts.hotelTimes?.checkOut);
    const mk = (kind: RowKind, date: string | null, own: string | null, def: string, title: string): Placed => ({
      date, sortTime: own ?? def,
      row: { ...base, key: `${i.id}-${kind}`, kind, group: 'HOTEL', title, subtitle: name, time: own ?? def, defaultTime: !own },
    });
    return [mk('CHECK_IN', stay?.checkIn ?? null, cin, DEFAULT_CHECK_IN, t('Otel girişi')), mk('CHECK_OUT', stay?.checkOut ?? null, cout, DEFAULT_CHECK_OUT, t('Otel çıkışı'))];
  }
  if (i.vertical === 'CAR') {
    const sub = [view.title, i.place?.trim()].filter(Boolean).join(' · ');
    const mk = (kind: RowKind, at: string | null, title: string): Placed => {
      const ok = !!parseLocal(at);
      return { date: ok ? at!.slice(0, 10) : null, sortTime: ok ? at!.slice(11, 16) : '99:99', row: { ...base, key: `${i.id}-${kind}`, kind, group: 'TRANSPORT', title, subtitle: sub || null, time: ok ? at!.slice(11, 16) : null } };
    };
    return [mk('CAR_PICKUP', str(i.request.pickupAt), t('Araç alış')), mk('CAR_RETURN', str(i.request.returnAt), t('Araç teslim'))];
  }
  if (i.vertical === 'FLIGHT' || i.vertical === 'BUS') {
    const w = i.when && parseLocal(i.when.departAt) ? i.when : null;
    const dur = w ? durationText(w.departAt, w.arriveAt, t) : null;
    let title: string; let subtitle: string | null;
    if (i.vertical === 'FLIGHT') {
      const f = flightLabel(i.label);
      const code = i.trip?.flightNumber ?? f.code;
      const route = w ? `${w.from} → ${w.to}` : f.route;
      title = route ? t('Uçuş {route}', { route }) : t('Uçuş {title}', { title: view.title });
      subtitle = [route ? code : null, dur].filter(Boolean).join(' · ') || null;
    } else {
      const route = w ? `${w.from} → ${w.to}` : busRoute(i.label);
      const company = i.place?.trim() || (i.label.includes(' · ') ? i.label.split(' · ')[0] : null);
      title = route ? t('Otobüs {route}', { route }) : t('Otobüs {title}', { title: view.title });
      subtitle = [company, dur].filter(Boolean).join(' · ') || null;
    }
    const date = w ? w.departAt.slice(0, 10) : (i.vertical === 'FLIGHT' && i.trip?.departureDate && ISO.test(i.trip.departureDate) ? i.trip.departureDate : null);
    const time = w ? w.departAt.slice(11, 16) : null;
    return [{ date, sortTime: time ?? '99:99', row: { ...base, key: `${i.id}-${i.vertical}`, kind: i.vertical, group: 'TRANSPORT', title, subtitle, time } }];
  }
  return [];
}

/** The whole plan: every day from the first to the last dated row, rows sorted by time. */
export function buildTimeline(items: TripItem[], opts: TimelineOptions = {}, t: TFn = trT): Timeline {
  const placed = items.flatMap(i => rowsOf(i, opts, t));
  const dated = placed.filter(p => p.date && toDate(p.date));
  const undated = placed.filter(p => !p.date || !toDate(p.date)).map(p => p.row);
  const dates = dated.map(p => p.date!).sort();
  const days: TimelineDay[] = [];
  if (dates.length) {
    const last = dates[dates.length - 1];
    for (let d = dates[0], n = 1; d <= last && n <= 366; d = addDays(d, 1), n++) {
      const rows = dated.filter(p => p.date === d).sort((a, b) => a.sortTime.localeCompare(b.sortTime)).map(p => p.row);
      days.push({ date: d, index: n, label: dayLabel(d, t), rows, free: rows.length === 0 });
    }
  }
  const hotel = items.find(i => i.vertical === 'HOTEL' && i.stay);
  const nights = hotel?.stay ? Math.max(0, Math.round(((toDate(hotel.stay.checkOut)?.getTime() ?? 0) - (toDate(hotel.stay.checkIn)?.getTime() ?? 0)) / 86_400_000)) || null : null;
  const passengers = items.map(i => i.trip?.passengers ?? 0).filter(n => n > 0);
  const partySize = opts.adults && opts.adults > 0 ? opts.adults : passengers.length ? Math.max(...passengers) : null;
  const currency = items[0]?.currency ?? null;
  // Same as the cart page: serviceFeeTotal(feePerPax, cartFlightLegs(items)), added to the TRY total.
  const serviceFee = currency === 'TRY' && opts.feePerPassenger ? serviceFeeTotal(opts.feePerPassenger, cartFlightLegs(items)) : 0;
  const total = items.length && currency && items.every(i => i.amount != null && i.currency === currency)
    ? { amount: items.reduce((sum, i) => sum + (i.amount ?? 0), 0) + serviceFee, currency } : null;
  return {
    days, undated, partySize, nights, dayCount: days.length,
    dateRange: days.length ? dateRangeText(days[0].date, days[days.length - 1].date, t) : null,
    budget: items.map(i => ({ itemId: i.id, vertical: i.vertical, title: cartItemDisplay(i).title, amount: i.amount, currency: i.currency })),
    serviceFee, total,
  };
}

/** "20-22 Aralık · 2 kişi · 3 gün" (parts without data are left out). */
export const summaryLine = (p: Pick<Timeline, 'dateRange' | 'partySize' | 'dayCount' | 'partyText'>, t: TFn = trT): string =>
  [p.dateRange, p.partyText || (p.partySize ? t('{partySize} kişi', { partySize: p.partySize }) : null), p.dayCount ? t('{dayCount} gün', { dayCount: p.dayCount }) : null].filter(Boolean).join(' · ');

/** The cart has a hotel stay and at least one flight, bus or car item: the trip plan is worth showing. */
export const hasTripPlan = (items: { vertical: string }[]): boolean =>
  items.some(i => i.vertical === 'HOTEL') && items.some(i => i.vertical === 'FLIGHT' || i.vertical === 'BUS' || i.vertical === 'CAR');

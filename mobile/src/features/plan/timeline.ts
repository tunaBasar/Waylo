/** Trip plan timeline (PHOTO-LED-DESIGN-CONTRACT 2.3): cart items -> days -> rows sorted by time. Pure, unit tested. */

import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;
import type { CartItem } from '@/api';
import { cartItemView } from '@/features/cart/display';
import { parseLocal } from '@/features/plan/tripTimes';
import { cartFlightLegs, serviceFeeTotal } from '@/features/flights/serviceFee';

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
  /** Rows of items without a date (old cart items). */
  undated: TimelineRow[];
  partySize: number | null;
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
  /** Translation function of the screen; Turkish when missing. */
  t?: TFn;
}

export const DEFAULT_CHECK_IN = '14:00';
export const DEFAULT_CHECK_OUT = '12:00';
export const FREE_DAY_TEXT = t('Serbest gün');

// Turkish source keys, translated where shown.
const MONTHS = [t('Ocak'), t('Şubat'), t('Mart'), t('Nisan'), t('Mayıs'), t('Haziran'), t('Temmuz'), t('Ağustos'), t('Eylül'), t('Ekim'), t('Kasım'), t('Aralık')];
const WEEKDAYS = [t('Pazar'), t('Pazartesi'), t('Salı'), t('Çarşamba'), t('Perşembe'), t('Cuma'), t('Cumartesi')];
const pad = (n: number) => String(n).padStart(2, '0');
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

const toDate = (iso: string): Date | null => { const m = ISO.exec(iso); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (iso: string, n: number) => { const d = toDate(iso)!; return toIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
const validTime = (t: string | null | undefined): string | null => (t && /^\d{2}:\d{2}$/.test(t) ? t : null);

/** "Cumartesi, 20 Aralık" */
export function dayLabel(iso: string, t: TFn = trT): string {
  const d = toDate(iso);
  return d ? `${t(WEEKDAYS[d.getDay()])}, ${d.getDate()} ${t(MONTHS[d.getMonth()])}` : iso;
}

/** "20-22 Aralık", "30 Aralık - 2 Ocak", "30 Aralık 2026 - 2 Ocak 2027" across years, "20 Aralık" for one day. */
export function dateRangeText(from: string, to: string, t: TFn = trT): string {
  const a = toDate(from); const b = toDate(to);
  if (!a || !b) return `${from} - ${to}`;
  const ma = t(MONTHS[a.getMonth()]); const mb = t(MONTHS[b.getMonth()]);
  if (from === to) return `${a.getDate()} ${ma}`;
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} ${ma} ${a.getFullYear()} - ${b.getDate()} ${mb} ${b.getFullYear()}`;
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${ma} - ${b.getDate()} ${mb}`;
  return `${a.getDate()}-${b.getDate()} ${mb}`;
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
/** Branch after the time in a rental detail ("… 10:00, Antalya Havalimanı"). */
const branchOf = (detail: string | null): string | null => (detail ? /\d{2}:\d{2},\s*(.+)$/.exec(detail)?.[1]?.trim() ?? null : null);
/** "TK 2412" style code from a flight label "TK2412 IST → AYT, 2 yolcu" or the trip tag. */
const flightNumberOf = (i: CartItem): string | null => i.trip?.flightNumber ?? (/^(\S+)\s/.exec(i.label)?.[1] ?? null);

interface Placed { date: string | null; sortTime: string; row: TimelineRow }

function rowsOf(i: CartItem, opts: TimelineOptions): Placed[] {
  const t = opts.t ?? trT;
  const view = cartItemView(i);
  const base = { itemId: i.id, defaultTime: false };
  if (i.vertical === 'HOTEL') {
    const stay = i.stay ?? (() => { const m = /(\d{4}-\d{2}-\d{2}) - (\d{4}-\d{2}-\d{2})$/.exec(i.label); return m ? { checkIn: m[1], checkOut: m[2] } : null; })();
    const name = view.title.split(' · ')[0];
    const cin = validTime(opts.hotelTimes?.checkIn); const cout = validTime(opts.hotelTimes?.checkOut);
    const mk = (kind: RowKind, date: string | null, own: string | null, def: string, title: string): Placed => ({
      date, sortTime: own ?? def,
      row: { ...base, key: `${i.id}-${kind}`, kind, group: 'HOTEL', title, subtitle: name, time: own ?? def, defaultTime: !own },
    });
    return [mk('CHECK_IN', stay?.checkIn ?? null, cin, DEFAULT_CHECK_IN, t('Otel girişi')), mk('CHECK_OUT', stay?.checkOut ?? null, cout, DEFAULT_CHECK_OUT, t('Otel çıkışı'))];
  }
  if (i.vertical === 'CAR') {
    const p = str(i.request.pickupAt); const r = str(i.request.returnAt);
    const place = branchOf(view.detail);
    const sub = [view.title, place].filter(Boolean).join(' · ');
    const mk = (kind: RowKind, at: string | null, title: string): Placed => {
      const d = parseLocal(at);
      return { date: d ? at!.slice(0, 10) : null, sortTime: d ? at!.slice(11, 16) : '99:99', row: { ...base, key: `${i.id}-${kind}`, kind, group: 'TRANSPORT', title, subtitle: sub || null, time: d ? at!.slice(11, 16) : null } };
    };
    return [mk('CAR_PICKUP', p, t('Araç alış')), mk('CAR_RETURN', r, t('Araç teslim'))];
  }
  if (i.vertical === 'FLIGHT' || i.vertical === 'BUS') {
    const w = i.when && parseLocal(i.when.departAt) ? i.when : null;
    const route = w ? `${w.from} → ${w.to}` : null;
    const dur = w ? durationText(w.departAt, w.arriveAt, t) : null;
    let title: string; let subtitle: string | null;
    if (i.vertical === 'FLIGHT') {
      const code = flightNumberOf(i);
      title = t('Uçuş {route}', { route: route ?? view.title });
      subtitle = [route ? code : null, dur].filter(Boolean).join(' · ') || null;
    } else {
      const company = i.label.includes(' · ') ? i.label.split(' · ')[0] : null;
      title = t('Otobüs {route}', { route: route ?? view.title });
      subtitle = [company, dur].filter(Boolean).join(' · ') || null;
    }
    const date = w ? w.departAt.slice(0, 10) : (i.vertical === 'FLIGHT' && i.trip?.departureDate && ISO.test(i.trip.departureDate) ? i.trip.departureDate : null);
    const time = w ? w.departAt.slice(11, 16) : null;
    return [{ date, sortTime: time ?? '99:99', row: { ...base, key: `${i.id}-${i.vertical}`, kind: i.vertical, group: 'TRANSPORT', title, subtitle, time } }];
  }
  return [];
}

/** The whole plan: every day from the first to the last dated row (and the hotel stay), rows sorted by time. */
export function buildTimeline(items: CartItem[], opts: TimelineOptions = {}): Timeline {
  const placed = items.flatMap((i) => rowsOf(i, opts));
  const dated = placed.filter((p) => p.date && toDate(p.date));
  const undated = placed.filter((p) => !p.date || !toDate(p.date)).map((p) => p.row);
  const dates = dated.map((p) => p.date!).sort();
  const days: TimelineDay[] = [];
  if (dates.length) {
    const last = dates[dates.length - 1];
    for (let d = dates[0], n = 1; d <= last && n <= 366; d = addDays(d, 1), n++) {
      const rows = dated.filter((p) => p.date === d).sort((a, b) => a.sortTime.localeCompare(b.sortTime)).map((p) => p.row);
      days.push({ date: d, index: n, label: dayLabel(d, opts.t ?? trT), rows, free: rows.length === 0 });
    }
  }
  const hotel = items.find((i) => i.vertical === 'HOTEL' && i.stay);
  const nights = hotel?.stay ? Math.max(0, Math.round(((toDate(hotel.stay.checkOut)?.getTime() ?? 0) - (toDate(hotel.stay.checkIn)?.getTime() ?? 0)) / 86_400_000)) || null : null;
  const passengers = items.map((i) => i.trip?.passengers ?? 0).filter((n) => n > 0);
  const partySize = opts.adults && opts.adults > 0 ? opts.adults : passengers.length ? Math.max(...passengers) : null;
  const currency = items[0]?.currency ?? null;
  const serviceFee = currency === 'TRY' && opts.feePerPassenger ? serviceFeeTotal(opts.feePerPassenger, cartFlightLegs(items)) : 0;
  const total = items.length && currency && items.every((i) => i.amount != null && i.currency === currency)
    ? { amount: items.reduce((t, i) => t + (i.amount ?? 0), 0) + serviceFee, currency } : null;
  return {
    days, undated, partySize, nights, dayCount: days.length,
    dateRange: days.length ? dateRangeText(days[0].date, days[days.length - 1].date, opts.t ?? trT) : null,
    budget: items.map((i) => ({ itemId: i.id, vertical: i.vertical, title: cartItemView(i).title, amount: i.amount, currency: i.currency })),
    serviceFee, total,
  };
}

/** "20-22 Aralık · 2 kişi · 3 gün" (parts without data are left out). */
export const summaryLine = (tl: Pick<Timeline, 'dateRange' | 'partySize' | 'dayCount'>, t: TFn = trT): string =>
  [tl.dateRange, tl.partySize ? t('{count} kişi', { count: tl.partySize }) : null, tl.dayCount ? t('{count} gün', { count: tl.dayCount }) : null].filter(Boolean).join(' · ');

/** The cart has a hotel stay and at least one transport or car item: the trip plan is worth showing. */
export const hasTripPlan = (items: CartItem[]): boolean =>
  items.some((i) => i.vertical === 'HOTEL') && items.some((i) => i.vertical === 'FLIGHT' || i.vertical === 'BUS' || i.vertical === 'CAR');

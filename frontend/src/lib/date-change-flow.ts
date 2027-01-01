/**
 * CHANGE-DATE-CONTRACT (D138), one path: "Tarihi değiştir" remembers the old order and item for this browser tab
 * (sessionStorage), the line "Tarih değiştiriyorsunuz: ..." follows the customer through search, cart and payment, the new
 * order is linked when it is created and the same page then offers step 2. Picking the new order by hand stays.
 * Twin of mobile/src/features/orders/dateChangeFlow.ts (same names, same behaviour; the app keeps it in memory).
 * The search of the same product is the D139 search (company-cancel-help searchAction), one helper for both.
 */
import { hotelName, searchAction, webHref, type HelpItem } from '@/lib/company-cancel-help';

export interface DateChangeItem extends HelpItem {
  childrenCount?: number | null;
}

export interface ActiveDateChange {
  oldOrderId: string;
  oldItemId: string;
  vertical: string;
  /** "Mavi Konak Kaş, 22-25 Ocak": the old booking as the customer knows it */
  label: string;
  /** currency of the old order, for the refund of step 2 */
  currency: string;
  /** set once the new order is linked (POST .../date-change) */
  newOrderId?: string | null;
  changeId?: string | null;
  /** y3-isitme-engelli-2: the old days and the days the customer chose ("YYYY-MM-DD"), compared before any payment */
  oldFrom?: string | null;
  oldTo?: string | null;
  wantFrom?: string | null;
  wantTo?: string | null;
}

export const DATE_CHANGE_INSTEAD = '{old} yerine {new}';
export const DATE_CHANGE_MISMATCH = 'Bu teklifin tarihleri ({actual}) seçtiğiniz yeni tarihlerle ({wanted}) aynı değil. Ödeme yapmayın, yeni tarihleri yeniden arayın.';

const d10 = (v: string | null | undefined) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** "20-23 Ocak yerine 27-30 Ocak"; null while the new days are not known. */
export function dateChangeInstead(a: ActiveDateChange | null, locale = 'tr-TR', t: TFn = fill): string | null {
  if (!a || !d10(a.oldFrom) || !d10(a.wantFrom)) return null;
  return t(DATE_CHANGE_INSTEAD, { old: shortRange(a.oldFrom, a.oldTo, locale), new: shortRange(a.wantFrom, a.wantTo, locale) });
}

/**
 * Before any payment inside a date change: the days of the offer or cart item against the days chosen. Returns the
 * sentence that stops the payment, or null when they agree (or the chosen days are unknown, e.g. an older tab).
 */
export function dateChangeMismatch(a: ActiveDateChange | null, vertical: string, from: string | null | undefined,
  to: string | null | undefined, locale = 'tr-TR', t: TFn = fill): string | null {
  if (!a || a.vertical !== vertical || a.newOrderId) return null;
  const wf = d10(a.wantFrom), wt = d10(a.wantTo), f = d10(from), tt = d10(to);
  if (!wf || !f) return null;
  if (wf === f && (!wt || !tt || wt === tt)) return null;
  return t(DATE_CHANGE_MISMATCH, { actual: shortRange(f, tt, locale), wanted: shortRange(wf, wt, locale) });
}

/** The second small fix of y3-2: a new check-in keeps the number of nights instead of clearing the check-out. */
export function keepNights(oldIn: string, oldOut: string, newIn: string): string {
  const day = (v: string) => Date.UTC(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10));
  if (!d10(oldIn) || !d10(oldOut) || !d10(newIn)) return '';
  const nights = Math.round((day(oldOut) - day(oldIn)) / 86400000);
  if (nights < 1) return '';
  return new Date(day(newIn) + nights * 86400000).toISOString().slice(0, 10);
}

export const DATE_CHANGE_KEY = 'waylo.dateChange';
export const DATE_CHANGE_LINE = 'Tarih değiştiriyorsunuz: {label}';
export const DATE_CHANGE_PAY_FIRST = 'Adım 1: Yeni rezervasyonu ödeyin. Eski rezervasyonunuz siz iptal edene kadar geçerli kalır.';
export const DATE_CHANGE_STEP2 = 'Adım 2: Eski rezervasyonu iptal et, {refund} iade';
export const DATE_CHANGE_DONE = 'Tarih değişikliği tamamlandı. Eski rezervasyon iptal edildi, iade kartınıza yapılacak.';
/** i4-cift-3: the one question before the old booking is cancelled, with its name, days and the exact refund. */
export const DATE_CHANGE_CONFIRM = '{label} iptal edilecek, {refund} kartınıza iade edilir. Emin misiniz?';

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (m, k: string) => (values && k in values ? String(values[k]) : m));

// Bus, car and hotel times are the wall clock of the place ("2027-01-20T21:30:00", no zone): the day is read from the
// text itself, never through the device's zone (a reader in Köln or London saw "21-21 Ocak").
const HAS_ZONE = /(Z|[+-]\d{2}:?\d{2})$/;
const ist = (iso: string, locale: string, o: Intl.DateTimeFormatOptions) =>
  new Date(iso.length === 10 || !HAS_ZONE.test(iso) ? `${iso.slice(0, 10)}T12:00:00+03:00` : iso).toLocaleDateString(locale, { timeZone: 'Europe/Istanbul', ...o });

/** "22-25 Ocak", "30 Ocak - 2 Şubat": the days of the old booking, no year. */
export function shortRange(from: string | null | undefined, to: string | null | undefined, locale = 'tr-TR'): string {
  if (!from) return '';
  if (!to || to.slice(0, 10) === from.slice(0, 10)) return ist(from, locale, { day: 'numeric', month: 'long' });
  const sameMonth = ist(from, locale, { month: 'long' }) === ist(to, locale, { month: 'long' });
  return sameMonth
    ? `${ist(from, locale, { day: 'numeric' })}-${ist(to, locale, { day: 'numeric', month: 'long' })}`
    : `${ist(from, locale, { day: 'numeric', month: 'long' })} - ${ist(to, locale, { day: 'numeric', month: 'long' })}`;
}

/** The old booking's name and days: hotel name, the bus route or the car line up to its first comma. */
export function dateChangeLabel(item: DateChangeItem, locale = 'tr-TR'): string {
  const desc = (item.description ?? '').trim();
  const name = item.vertical === 'HOTEL' ? hotelName(desc) ?? desc
    : item.vertical === 'BUS' ? (/^(.+? - .+?),/.exec(desc)?.[1] ?? desc)
    : desc.split(',')[0].trim();
  const days = item.vertical === 'HOTEL' ? shortRange(item.checkIn, item.checkOut, locale) : shortRange(item.pickupAt, item.returnAt, locale);
  return days ? `${name}, ${days}` : name;
}

/**
 * The search for the same product on another date. Hotel: the same hotel page with the party; car and bus: the D139 search
 * of the same branches or route, prefilled with the old days (the customer changes them there). Else the support topic.
 */
export function rebookHref(item: DateChangeItem, stay?: { checkIn: string; checkOut: string } | null): string {
  if (item.vertical === 'HOTEL' && item.hotelId) {
    // i4-cift-3: the new days chosen on the order travel to the hotel page, which searches them at once
    const q = new URLSearchParams();
    if (stay && /^\d{4}-\d{2}-\d{2}$/.test(stay.checkIn) && /^\d{4}-\d{2}-\d{2}$/.test(stay.checkOut) && stay.checkOut > stay.checkIn) {
      q.set('checkIn', stay.checkIn); q.set('checkOut', stay.checkOut);
    }
    if (item.adults) q.set('adults', String(item.adults));
    const s = q.toString();
    return `/hotels/${encodeURIComponent(item.hotelId)}${s ? `?${s}` : ''}`;
  }
  if (item.vertical === 'CAR' || item.vertical === 'BUS') {
    const a = searchAction(item, null, fill);
    if (a) return webHref(a);
    return item.vertical === 'CAR' ? '/vehicles' : '/bus';
  }
  return '/support?topic=DATE_CHANGE';
}

/** The pages that show the line: hotel, search, cart and payment (the orders page pays). */
export function dateChangeShownOn(path: string | null | undefined): boolean {
  return /^\/(hotels|bus|vehicles|cart|orders)(\/|$)/.test(path ?? '');
}

/** The created order to link by itself: a new one of the same kind (hotel, car, bus), not the old order, nothing linked yet. */
export function orderToLink(active: ActiveDateChange | null, created: { id: string; items?: { vertical: string }[] | null } | null | undefined): string | null {
  if (!active || active.newOrderId || !created || created.id === active.oldOrderId) return null;
  return (created.items ?? []).some(i => i.vertical === active.vertical) ? created.id : null;
}

interface KeyStore { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
const tab = (): KeyStore | null => (typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null);

export function readDateChange(store: KeyStore | null = tab()): ActiveDateChange | null {
  try {
    const v = JSON.parse(store?.getItem(DATE_CHANGE_KEY) ?? 'null') as ActiveDateChange | null;
    return v && typeof v.oldOrderId === 'string' && typeof v.oldItemId === 'string' && typeof v.label === 'string' ? v : null;
  } catch {
    return null;
  }
}

export function saveDateChange(v: ActiveDateChange, store: KeyStore | null = tab()): void {
  try { store?.setItem(DATE_CHANGE_KEY, JSON.stringify(v)); } catch { /* private mode: the manual way stays */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DATE_CHANGE_KEY));
}

export function clearDateChange(store: KeyStore | null = tab()): void {
  try { store?.removeItem(DATE_CHANGE_KEY); } catch { /* nothing to clear */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DATE_CHANGE_KEY));
}

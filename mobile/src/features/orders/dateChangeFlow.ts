/**
 * CHANGE-DATE-CONTRACT (D138), one path: twin of frontend/src/lib/date-change-flow.ts (same names, same behaviour). The app
 * keeps the remembered date change in memory (state of the running app, gone when the app is closed, as the web tab).
 * The search of the same product is the D139 search (companyCancelHelp searchAction), one helper for both.
 */
import { hotelName, searchAction, type HelpAction, type HelpItem } from './companyCancelHelp';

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
 * The search for the same product on another date: the hotel screen with the party, or the D139 search action of the same
 * branches or route (the screen turns it into its route with appHref). A string is a plain route.
 */
export function rebookHref(item: DateChangeItem, stay?: { checkIn: string; checkOut: string } | null): string | HelpAction {
  if (item.vertical === 'HOTEL' && item.hotelId) {
    // i4-cift-3: the new days chosen on the order travel to the hotel page, which searches them at once
    const q = new URLSearchParams();
    if (stay && /^\d{4}-\d{2}-\d{2}$/.test(stay.checkIn) && /^\d{4}-\d{2}-\d{2}$/.test(stay.checkOut) && stay.checkOut > stay.checkIn) {
      q.set('checkIn', stay.checkIn); q.set('checkOut', stay.checkOut);
    }
    if (item.adults) q.set('adults', String(item.adults));
    const s = q.toString();
    return `/hotel/${encodeURIComponent(item.hotelId)}${s ? `?${s}` : ''}`;
  }
  if (item.vertical === 'CAR' || item.vertical === 'BUS') {
    return searchAction(item, null, fill) ?? (item.vertical === 'CAR' ? '/cars' : '/bus');
  }
  return '/support/new?topic=DATE_CHANGE';
}

/** The created order to link by itself: a new one of the same kind (hotel, car, bus), not the old order, nothing linked yet. */
export function orderToLink(active: ActiveDateChange | null, created: { id: string; items?: { vertical: string }[] | null } | null | undefined): string | null {
  if (!active || active.newOrderId || !created || created.id === active.oldOrderId) return null;
  return (created.items ?? []).some((i) => i.vertical === active.vertical) ? created.id : null;
}

let current: ActiveDateChange | null = null;
const listeners = new Set<() => void>();
const emit = () => { listeners.forEach((f) => f()); };

export function readDateChange(): ActiveDateChange | null { return current; }
export function saveDateChange(v: ActiveDateChange): void { current = v; emit(); }
export function clearDateChange(): void { current = null; emit(); }
export function subscribeDateChange(f: () => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }

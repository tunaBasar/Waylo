import { getActiveLocale, isTurkishLocale } from '@/i18n/activeLocale';
/** Round trip search "Gidiş-dönüş" (FLIGHT-SUPPLIER-CONTRACT.md section 11): pure helpers. No I/O. */

import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;
import type { CartItem } from '@/api';
import { money } from '@/features/format';
import { legCartTotal, type LegOffer } from '@/features/plan/legCart';
/** i7-6: one date form per language: "10.02.2027" / "10/02/2027". */
const dateSep = (): string => (isTurkishLocale(getActiveLocale()) ? '.' : '/');

export type TripMode = 'oneway' | 'round';

// Turkish source keys, translated where shown.
const MONTHS_TR = [t('Ocak'), t('Şubat'), t('Mart'), t('Nisan'), t('Mayıs'), t('Haziran'), t('Temmuz'), t('Ağustos'), t('Eylül'), t('Ekim'), t('Kasım'), t('Aralık')];

/** "8 Aralık" for yyyy-MM-dd, the raw text when malformed. */
function dayMonthLong(iso: string, t: TFn = trT): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const mo = Number(m[2]);
  return mo >= 1 && mo <= 12 ? `${Number(m[3])} ${t(MONTHS_TR[mo - 1])}` : iso;
}

/** "Gidiş: IST → AYT, 8 Aralık" / "Dönüş: AYT → IST, 12 Aralık". */
export function legTitle(leg: 'out' | 'back', from: string, to: string, dateIso: string, t: TFn = trT): string {
  const date = dayMonthLong(dateIso, t);
  return leg === 'out' ? t('Gidiş: {from} → {to}, {date}', { from, to, date }) : t('Dönüş: {from} → {to}, {date}', { from, to, date });
}

/** Null when the return date is fine: set, not before the departure date, not in the past (todayIso = Istanbul day). */
export function returnDateError(departIso: string, returnIso: string | null | undefined, todayIso: string, t: TFn = trT): string | null {
  if (!returnIso || !/^\d{4}-\d{2}-\d{2}$/.test(returnIso)) return t('Dönüş tarihini seçin.');
  if (returnIso < todayIso) return t('Geçmiş bir tarih seçilemez.');
  if (returnIso < departIso) return t('Dönüş tarihi gidiş tarihinden önce olamaz.');
  return null;
}

/** Departing later than the chosen return pulls the return date along (never before the departure). */
export function clampReturn(departIso: string, returnIso: string): string {
  return returnIso < departIso ? departIso : returnIso;
}

/** "Gidiş ve dönüş sepette: ₺3.400,00" when both legs have an offer in the cart (same currency), else null. */
export function bothInCartText(items: CartItem[], outOffers: LegOffer[], backOffers: LegOffer[], t: TFn = trT): string | null {
  const out = legCartTotal(items, outOffers);
  const back = legCartTotal(items, backOffers);
  if (!out || !back || out.currency !== back.currency) return null;
  return t('Gidiş ve dönüş sepette: {amount}', { amount: money(out.total + back.total, out.currency) });
}

// ── PERSONA-FIXES-CONTRACT 7.9 (same texts as the web): nobody buys one way by mistake ──
export const ONLY_OUTBOUND_BUY_TEXT = t('Yalnız gidişi al');
export const ADD_AND_PICK_RETURN_TEXT = t('Sepete ekle ve dönüşü seç');
export const RETURN_MISSING_TEXT = t('Dönüş uçuşu seçilmedi');
/** s5: the customer keeps the trip one way: the notice goes (the item's round is dropped) */
export const KEEP_ONE_WAY_TEXT = t('Tek yön kalsın');
export const PICK_RETURN_LINK_TEXT = t('Dönüşü seç');

/** "Bu yalnız gidiş uçuşu. Dönüş: 20.02.2027" */
export const onlyOutboundText = (returnDate: string, t: TFn = trT): string =>
  t('Bu yalnız gidiş uçuşu. Dönüş: {date}', { date: returnDate.replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_m, y: string, mo: string, d: string) => `${d}${dateSep()}${mo}${dateSep()}${y}`) });

/** A valid yyyy-MM-dd return day from a link, else null. */
export const returnDateParam = (raw: unknown): string | null => (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null);

/** True when a FLIGHT item of the cart leaves on the return day (the return leg is chosen). */
export function returnLegInCart(items: Pick<CartItem, 'vertical' | 'trip' | 'when'>[], returnDate: string): boolean {
  // s5: a leg without trip facts (Duffel, older items) still counts by its departure day
  return items.some((i) => i.vertical === 'FLIGHT' && (i.trip?.departureDate === returnDate || i.when?.departAt?.slice(0, 10) === returnDate));
}

/** Return days of round trip items whose return leg is not in the cart yet. */
export function missingReturns(items: Pick<CartItem, 'vertical' | 'trip' | 'round' | 'when'>[]): string[] {
  const out: string[] = [];
  for (const i of items) {
    if (i.vertical !== 'FLIGHT' || !i.round || returnLegInCart(items, i.round.returnDate)) continue;
    if (!out.includes(i.round.returnDate)) out.push(i.round.returnDate);
  }
  return out;
}

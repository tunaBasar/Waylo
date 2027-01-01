// Round trip search "Gidiş-dönüş" (FLIGHT-SUPPLIER-CONTRACT.md section 11): pure helpers, no I/O.
// URL: /flights?from=&to=&date=&adults=&trip=round&returnDate=YYYY-MM-DD (one-way links have no trip/returnDate).
import type { CartItem } from './cart';
import { legCartTotal } from './plan';
// Import-free t() default so node tests load the file as is (I18N-GLOSSARY: `t: TFn = trT` last).
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `childAges` / `infantAges` (FLIGHT-CHILDREN-CONTRACT 5) only when the party has children or lap infants. */
/** i7-6: one date form per language, inline so node tests load this file without imports (same rule as lib/short-date). */
const dateSep = (): string => (typeof document !== 'undefined' && document.documentElement.lang === 'en' ? '/' : '.');
export interface FlightSearch { from: string; to: string; date: string; adults: number; returnDate: string | null; childAges?: number[]; infantAges?: number[] }

/** "8 Aralık" for yyyy-MM-dd, the raw text when malformed. */
export function dayMonthLong(iso: string, t: TFn = trT): string {
  const m = ISO.exec(iso);
  if (!m) return iso;
  const mo = Number(m[2]);
  return mo >= 1 && mo <= 12 ? t('{day} {month}', { day: Number(m[3]), month: t(MONTHS_TR[mo - 1]) }) : iso;
}

/** "Gidiş: IST → AYT, 8 Aralık" / "Dönüş: AYT → IST, 12 Aralık". */
export function legTitle(leg: 'out' | 'back', from: string, to: string, dateIso: string, t: TFn = trT): string {
  const date = dayMonthLong(dateIso, t);
  return leg === 'out' ? t('Gidiş: {from} → {to}, {date}', { from, to, date }) : t('Dönüş: {from} → {to}, {date}', { from, to, date });
}

/** The return day of a URL: only with trip=round and a valid yyyy-MM-dd; anything else is one-way. */
export function returnDateOf(trip: string | null | undefined, returnDate: string | null | undefined): string | null {
  return trip === 'round' && returnDate && ISO.test(returnDate) ? returnDate : null;
}

/** Null when the return date is fine: set, not in the past, not before the departure (same day is allowed). */
export function returnDateError(departIso: string, returnIso: string | null | undefined, todayIso: string, t: TFn = trT): string | null {
  if (!returnIso || !ISO.test(returnIso)) return t('Dönüş tarihini seçin.');
  if (returnIso < todayIso) return t('Geçmiş bir tarih seçilemez.');
  if (returnIso < departIso) return t('Dönüş tarihi gidiş tarihinden önce olamaz.');
  return null;
}

/** Departing later than the chosen return pulls the return day along. */
export const clampReturn = (departIso: string, returnIso: string): string => (returnIso < departIso ? departIso : returnIso);

/** Query string of the results page. One-way keeps today's links (no trip, no returnDate). */
export function flightsQuery(s: FlightSearch): URLSearchParams {
  return new URLSearchParams({
    from: s.from, to: s.to, date: s.date,
    ...(s.adults > 1 ? { adults: String(s.adults) } : {}),
    ...(s.childAges && s.childAges.length > 0 ? { childAges: s.childAges.join(',') } : {}),
    ...(s.infantAges && s.infantAges.length > 0 ? { infantAges: s.infantAges.join(',') } : {}),
    ...(s.returnDate ? { trip: 'round', returnDate: s.returnDate } : {}),
  });
}

/** Offer page link; `back` returns to the same results after "Sepete ekle". The party's ages ride along ("&childAges=8,4"). */
export function offerHref(offerId: string, adults: number, back?: string, ages?: { childAges?: number[]; infantAges?: number[] }): string {
  const a = `${ages?.childAges && ages.childAges.length > 0 ? `&childAges=${ages.childAges.join(',')}` : ''}${ages?.infantAges && ages.infantAges.length > 0 ? `&infantAges=${ages.infantAges.join(',')}` : ''}`;
  return `/flights/offer?id=${encodeURIComponent(offerId)}&adults=${adults}${a}${back ? `&back=${encodeURIComponent(back)}` : ''}`;
}

/** Only an internal flight results link is a valid back target (never an arbitrary URL). */
export function safeBack(back: string | null | undefined): string | null {
  return back && /^\/flights\?[^#\s]*$/.test(back) ? back : null;
}

type LegOffer = { flightNumber: string; departureTime: string; cabin?: string };

/** "Gidiş ve dönüş sepette: ₺3.400,00" when both legs have an offer in the cart (same currency), else null. */
export function bothInCartText(items: CartItem[], outOffers: LegOffer[], backOffers: LegOffer[], t: TFn = trT, locale = 'tr-TR'): string | null {
  const out = legCartTotal(items, outOffers);
  const back = legCartTotal(items, backOffers);
  if (!out || !back || out.currency !== back.currency) return null;
  const sum = new Intl.NumberFormat(locale, { style: 'currency', currency: out.currency, currencyDisplay: 'narrowSymbol' }).format(out.total + back.total);
  return t('Gidiş ve dönüş sepette: {sum}', { sum });
}

// ── PERSONA-FIXES-CONTRACT 7.9: nobody buys one way by mistake ──

/** The return leg a cart item or an offer page still waits for: its day and the results list to pick it from. */
export interface PendingReturn { returnDate: string; returnList: string }

export const ONLY_OUTBOUND_BUY_TEXT = 'Yalnız gidişi al';
export const ADD_AND_PICK_RETURN_TEXT = 'Sepete ekle ve dönüşü seç';
export const RETURN_MISSING_TEXT = 'Dönüş uçuşu seçilmedi';
/** s5: the customer keeps the trip one way: the notice goes (the item's round is dropped) */
export const KEEP_ONE_WAY_TEXT = 'Tek yön kalsın';
export const PICK_RETURN_LINK_TEXT = 'Dönüşü seç';

/** "20.02.2027" for yyyy-MM-dd. */
const trDay = (iso: string): string => iso.replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_m, y: string, mo: string, d: string) => `${d}${dateSep()}${mo}${dateSep()}${y}`);

/** "Bu yalnız gidiş uçuşu. Dönüş: 20.02.2027" */
export const onlyOutboundText = (returnDate: string, t: TFn = trT): string => t('Bu yalnız gidiş uçuşu. Dönüş: {returnDate}', { returnDate: trDay(returnDate) });

/**
 * The offer page of the outbound leg of a round trip search: `back` (the results link) has trip=round and a return day,
 * and the offer leaves on the search's departure day. The return list is the same results page at its return section.
 * Null for one-way searches and for the return leg itself.
 */
export function pendingReturnOf(back: string | null | undefined, offerDepartureDay: string): PendingReturn | null {
  const safe = safeBack(back);
  if (!safe) return null;
  const q = new URLSearchParams(safe.slice(safe.indexOf('?') + 1));
  const returnDate = returnDateOf(q.get('trip'), q.get('returnDate'));
  if (!returnDate || q.get('date') !== offerDepartureDay) return null;
  return { returnDate, returnList: `${safe}#leg-back` };
}

/** True when a FLIGHT item of the cart leaves on the return day (the return leg is chosen). */
export function returnLegInCart(items: Pick<CartItem, 'vertical' | 'trip' | 'when'>[], returnDate: string): boolean {
  // s5: a leg without trip facts (Duffel, older items) still counts by its departure day
  return items.some(i => i.vertical === 'FLIGHT' && (i.trip?.departureDate === returnDate || i.when?.departAt?.slice(0, 10) === returnDate));
}

/** Cart items of a round trip whose return leg is not in the cart yet (one notice per missing return). */
export function missingReturns(items: Pick<CartItem, 'vertical' | 'trip' | 'round' | 'when'>[]): PendingReturn[] {
  const out: PendingReturn[] = [];
  for (const i of items) {
    if (i.vertical !== 'FLIGHT' || !i.round || returnLegInCart(items, i.round.returnDate)) continue;
    if (!out.some(r => r.returnDate === i.round?.returnDate)) out.push(i.round);
  }
  return out;
}

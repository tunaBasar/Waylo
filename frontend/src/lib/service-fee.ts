/** FLIGHT-AGENT-CONTRACT.md section 1: per passenger per flight leg platform service fee. Pure helpers (api in lib/pricing.ts). */
// Import-free t() default so node tests load the file as is (I18N-GLOSSARY: `t: TFn = trT` last).
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);
/** Sentences joined with a full stop between them ("... ücretsiz iptal. Hizmet bedeli iade edilmez."); twin of the app's cart/display.ts. */
export const joinSentences = (...parts: (string | null | undefined)[]): string =>
  parts.map((p) => (p ?? '').trim()).filter(Boolean).map((p) => (/[.!?]$/.test(p) ? p : `${p}.`)).join(' ');

export interface ServiceFee {
  vertical: string;
  amount: number;
  currency: string;
  enabled: boolean;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface ServiceFeeChange {
  oldAmount: number | null;
  newAmount: number;
  oldEnabled: boolean | null;
  newEnabled: boolean;
  changedBy: string | null;
  changedAt: string;
}

export const SERVICE_FEE_NOT_REFUNDED = 'Hizmet bedeli iade edilmez.';
export const FEE_ITEM_NOTE = 'müşteri iptalinde iade edilmez, havayolu veya Waylo iptalinde iade edilir';
export const SERVICE_FEE_TOTAL_LABEL = 'Hizmet bedeli dahil toplam';

const tl = (v: number, locale = 'tr-TR') => v.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The fee that applies, 0 when switched off or unknown. */
export function effectiveFee(fee: ServiceFee | null | undefined): number {
  return fee && fee.enabled && Number(fee.amount) > 0 ? Number(fee.amount) : 0;
}

/** "Hizmet bedeli (yolcu başına 49,00 TL)" (section 1.2), null when there is no fee. */
export function serviceFeeLabel(perPassenger: number, t: TFn = trT, locale = 'tr-TR'): string | null {
  return perPassenger > 0 ? t('Hizmet bedeli (yolcu başına {perPassenger} TL)', { perPassenger: tl(perPassenger, locale) }) : null;
}

/** Fee of a booking: per passenger x passengers x legs. */
export function serviceFeeTotal(perPassenger: number, passengers: number, legs = 1): number {
  return Math.round(perPassenger * passengers * legs * 100) / 100;
}

/** Section 2, decided by the legal lane (DECISIONS-3112 6.5): one sentence per flight, carrier and Waylo's role. No selling
 * organization name until a real company is entered. DUFFEL tickets are issued by the airline. */
export const FLIGHT_ROLE_TEXT = 'Bu uçuşu {name} gerçekleştirir, Waylo satışa aracılık eder.';
export const FLIGHT_ROLE_DUFFEL_TEXT = 'Bu uçuşu {name} gerçekleştirir. Bileti havayolu düzenler, Waylo satışa aracılık eder.';
export function carrierAgentLines(airline: string | null | undefined, t: TFn = trT, supplier?: string | null): string[] {
  const name = airline && airline.trim() ? airline.trim() : t('Havayolu');
  return [t(supplier === 'DUFFEL' ? FLIGHT_ROLE_DUFFEL_TEXT : FLIGHT_ROLE_TEXT, { name })];
}

const AIRLINES: Record<string, string> = {
  TK: 'Türk Hava Yolları', PC: 'Pegasus', XQ: 'SunExpress', VF: 'AJet', '2B': 'AJet', LH: 'Lufthansa', KK: 'AtlasGlobal',
};

/** Carrier name from the flight number prefix ("TK100" -> "Türk Hava Yolları"), else the two-letter code. */
export function airlineFromFlightNumber(flightNumber: string | null | undefined): string | null {
  const code = (flightNumber ?? '').trim().toUpperCase().slice(0, 2);
  if (!/^[A-Z0-9]{2}$/.test(code)) return null;
  return AIRLINES[code] ?? code;
}

/** Flight passenger legs in a cart: group items count their passengers, an old single-passenger item counts 1. */
export function cartFlightLegs(items: { vertical: string; request: Record<string, unknown> }[]): number {
  return items.filter(i => i.vertical === 'FLIGHT')
    // FLIGHT-CHILDREN-CONTRACT 2: the fee is per seated passenger; lap infants (type INFANT) pay none.
    .reduce((n, i) => n + (Array.isArray(i.request.flightPassengers)
      ? i.request.flightPassengers.filter((p) => (p as { type?: unknown } | null)?.type !== 'INFANT').length : 1), 0);
}

/**
 * PERSONA-FIXES-CONTRACT 7.7: the price an item line of the cart shows. A TRY flight item carries the fee of its seated
 * passengers (cartFlightLegs of that one item); other items and currencies stay as they are. The cart total stays
 * totals + serviceFeeTotal(fee, cartFlightLegs(items)), the item lines add up to it, the fee is never counted twice.
 */
export function cartItemShownAmount(item: { vertical: string; amount: number | null; currency: string | null; request: Record<string, unknown> }, perPassenger: number): number | null {
  if (item.amount == null) return null;
  if (item.vertical !== 'FLIGHT' || item.currency !== 'TRY' || perPassenger <= 0) return item.amount;
  return Math.round((item.amount + serviceFeeTotal(perPassenger, cartFlightLegs([item]))) * 100) / 100;
}

/** Parses "49", "49,5" or "49.50" into a fee 0..10000 with at most two decimals, else null. */
export function parseFee(input: string): number | null {
  const raw = input.trim();
  const s = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const v = Number(s);
  return v >= 0 && v <= 10000 ? v : null;
}

/** Cart summary: the item lines already carry the flight fee, so the first number is their sum and the fee is named as contained. */
export const FEE_IN_LINES_TEXT = 'Satırlara dahil';

/** "Ürünler (4)" = sum of the lines as shown (fare + fee); `contained` is the fee inside it (0 outside TRY). */
export function cartSummaryNumbers(fareSum: number, fee: number): { items: number; contained: number } {
  return { items: Math.round((fareSum + Math.max(0, fee)) * 100) / 100, contained: Math.max(0, fee) };
}

/**
 * i2-aile-3: the fee line in words: "3 yolcu, 2 uçuş, bebek ücretsiz" instead of "6 yolcu-bacak". When the flights
 * of the cart carry different numbers of passengers, "5 yolcu-uçuş" (the legs the fee is counted on).
 */
export function feeLegsText(items: { vertical: string; request: Record<string, unknown> }[], t: TFn = trT): string {
  const flights = items.filter(i => i.vertical === 'FLIGHT');
  const pax = flights.map(i => (Array.isArray(i.request.flightPassengers) ? i.request.flightPassengers as { type?: unknown }[] : null));
  const seated = pax.map(p => (p ? p.filter(x => x?.type !== 'INFANT').length : 1));
  const babies = pax.some(p => !!p && p.some(x => x?.type === 'INFANT'));
  const same = seated.every(n => n === seated[0]);
  const head = flights.length === 0 ? ''
    : same ? t('{pax} yolcu, {flights} uçuş', { pax: seated[0], flights: flights.length })
    : t('{legs} yolcu-uçuş', { legs: seated.reduce((a, b) => a + b, 0) });
  return babies && head ? t('{head}, bebek ücretsiz', { head }) : head;
}

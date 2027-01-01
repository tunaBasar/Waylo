/**
 * DECISIONS-3112-CONTRACT.md 10.2: the money section of /isletme. Pure rules (no React, no imports) so node --test can run
 * them. The numbers come from the public endpoint at request time, nothing is invented here.
 */

export type PublicRateKey = 'HOTEL' | 'CAR' | 'BUS' | 'TOUR';
export interface PublicRate { vertical: PublicRateKey; rate: number }
export interface PublicPricing { rates: PublicRate[]; payoutBusinessDays: number | null }

export const PAYOUT_DAYS_MIN = 1;
export const PAYOUT_DAYS_MAX = 60;

interface RowInfo { key: PublicRateKey; label: string; opens: string }

/** Display order, name, and when the money opens for that business type. */
export const MONEY_ROWS: RowInfo[] = [
  { key: 'HOTEL', label: 'Otel', opens: 'Girişte misafirin QR kodu okutulduğunda' },
  { key: 'BUS', label: 'Otobüs firması', opens: 'Binişte yolcunun QR kodu okutulduğunda' },
  { key: 'CAR', label: 'Araç kiralama', opens: 'İşletme aracın iadesini onayladığında' },
  { key: 'TOUR', label: 'Seyahat acentesi', opens: 'Kalkış gününde yolcunun bileti okutulduğunda' },
];

export const EXAMPLE_NOTE = 'Örnekler yalnızca komisyonu gösterir. Muafiyetiniz yoksa yasal stopaj ayrıca kesilir.';

export const PAYOUT_HOW = 'Talep ettiğinizde banka hesabınıza';

/** 1 to 60 whole business days, anything else (empty, 0, 61, 2.5, text) is no value. */
export function validPayoutDays(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null;
  return value >= PAYOUT_DAYS_MIN && value <= PAYOUT_DAYS_MAX ? value : null;
}

/** Admin field text to the value: '' = clear (null), a valid whole number, or undefined for an invalid entry. */
export function parsePayoutDaysInput(raw: string): number | null | undefined {
  const t = raw.trim();
  if (t === '') return null;
  if (!/^\d{1,3}$/.test(t)) return undefined;
  return validPayoutDays(Number(t)) ?? undefined;
}

/** The body of GET /api/public/commission-rates (ApiResponse data). Unknown shapes give null, never a guess. */
export function parsePublicPricing(data: unknown): PublicPricing | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as { rates?: unknown; payoutBusinessDays?: unknown };
  if (!Array.isArray(d.rates)) return null;
  const rates: PublicRate[] = [];
  for (const r of d.rates) {
    const row = r as { vertical?: unknown; rate?: unknown };
    const info = MONEY_ROWS.find(m => m.key === row.vertical);
    const rate = typeof row.rate === 'number' ? row.rate : Number(row.rate);
    if (!info || !Number.isFinite(rate) || rate <= 0 || rate >= 1) continue;
    if (rates.some(x => x.vertical === info.key)) continue;
    rates.push({ vertical: info.key, rate });
  }
  return { rates, payoutBusinessDays: validPayoutDays(d.payoutBusinessDays) };
}

/** Reads the public endpoint. Any failure, timeout or odd answer is null: the page then shows no numbers. */
export async function fetchPublicPricing(base: string, fetchImpl: typeof fetch = fetch, timeoutMs = 3000): Promise<PublicPricing | null> {
  try {
    const res = await fetchImpl(`${base}/api/public/commission-rates`, {
      cache: 'no-store', signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: unknown };
    return parsePublicPricing(body.data);
  } catch {
    return null;
  }
}

/** 0.1 -> "%10", 0.125 -> "%12,5". */
export function percentText(rate: number): string {
  return `%${String(Math.round(rate * 10000) / 100).replace('.', ',')}`;
}

export interface MoneyRow { key: PublicRateKey; label: string; percent: string; opens: string; example: string | null }

const TL = (n: number) => `${n.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} TL`;

/** Example on 1.000 TL with that row's rate: commission rounded half even to the kuruş, the rest is the company's. */
export function exampleText(rate: number): string {
  const cents = Math.round(rate * 100000);
  const commission = roundHalfEven(cents) / 100;
  return `1.000 TL'lik bir satışta komisyon ${TL(commission)}, komisyondan sonra kalan ${TL(1000 - commission)} olur.`;
}

function roundHalfEven(x: number): number {
  const f = Math.floor(x);
  const diff = x - f;
  if (Math.abs(diff - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1;
  return Math.round(x);
}

/** One row per rate that exists (a TOUR row only with a TOUR rate), in the fixed order. No rates, no rows. */
export function moneyRows(pricing: PublicPricing | null): MoneyRow[] {
  if (!pricing) return [];
  const out: MoneyRow[] = [];
  for (const info of MONEY_ROWS) {
    const r = pricing.rates.find(x => x.vertical === info.key);
    if (r) out.push({ key: info.key, label: info.label, percent: percentText(r.rate), opens: info.opens, example: exampleText(r.rate) });
  }
  return out;
}

/** When the money opens: always for hotel, bus and car (also when the rates are missing), a tour only with a TOUR rate. */
export function openingRows(pricing: PublicPricing | null): { key: PublicRateKey; label: string; opens: string }[] {
  const hasTour = !!pricing?.rates.some(r => r.vertical === 'TOUR');
  return MONEY_ROWS.filter(m => m.key !== 'TOUR' || hasTour).map(({ key, label, opens }) => ({ key, label, opens }));
}

/** "N iş günü" sentence, null when the admin gave no number: an empty value is no promise. */
export function payoutPromise(pricing: PublicPricing | null): string | null {
  const days = validPayoutDays(pricing?.payoutBusinessDays);
  return days === null ? null : `Ödeme talebiniz ${days} iş günü içinde hesabınıza geçer.`;
}

/**
 * D137 item 4, one sentence for /isletme and Kazançlar, what the code does: the hotel's share opens when the code is
 * scanned at check-in (package-booking VoucherService; NoShowService opens it at 12:00 of the check-out day when the guest
 * does not come); iyzico pays the opened share to the bank account itself, what it does not pay stays as "çekilebilir
 * bakiye" and goes out on request after the admin's number of business days (D124). No days number, no day promise.
 */
export function hotelMoneySentence(payoutBusinessDays: number | null | undefined): string {
  const days = validPayoutDays(payoutBusinessDays);
  return 'Misafirin kodu girişte okutulunca (misafir gelmezse çıkış günü 12:00\'de) payınız açılır; ödeme kuruluşu iyzico bu tutarı '
    + 'banka hesabınıza kendisi gönderir, göndermediği kısım Kazançlar sayfasında çekilebilir bakiye olarak bekler ve '
    + (days === null ? 'talep ettiğinizde Waylo onaylayıp havaleyle gönderir.' : `talep ettiğinizde ${days} iş günü içinde hesabınıza geçer.`);
}

/** The tax rates the example assumes (hotel night in 2027: KDV %10, konaklama vergisi %1, as the orders of s1 show); the order uses its own tax lines. */
export const EXAMPLE_TAXES = { kdv: 0.10, konaklama: 0.01 } as const;
export const EXAMPLE_NIGHT = 1500;
export const WITHHOLDING_RATE = 0.01;

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * 1.500 TL night with the commission rate: the same steps as the code. Commission on the sale price (CommissionService);
 * stopaj base = price without KDV and konaklama vergisi (WithholdingBase: B = price / (1 + rates), taxes = B x rate each,
 * base = price - taxes); stopaj = 1 % of the base, half up (WithholdingTaxService); exempt profiles have none.
 */
export function hotelNightExample(rate: number) {
  const price = EXAMPLE_NIGHT;
  const commission = r2(roundHalfEven(price * rate * 100) / 100);
  const b = price / (1 + EXAMPLE_TAXES.kdv + EXAMPLE_TAXES.konaklama);
  const base = r2(price - r2(b * EXAMPLE_TAXES.kdv) - r2(b * EXAMPLE_TAXES.konaklama));
  const withheld = r2(base * WITHHOLDING_RATE);
  return { price, commission, base, withheld, arrives: r2(price - commission - withheld), arrivesExempt: r2(price - commission) };
}

export function hotelNightExampleText(rate: number): string {
  const e = hotelNightExample(rate);
  return `Örnek: ${TL(e.price)} bir gecede Waylo'nun payı ${percentText(rate)} ile ${TL(e.commission)}; stopaj, KDV (%10) ve konaklama vergisi (%1) `
    + `dışındaki ${TL(e.base)} üzerinden %1 yani ${TL(e.withheld)}; size ${TL(e.arrives)} gelir, stopaj muafiyetiniz varsa ${TL(e.arrivesExempt)}. `
    + 'KDV ve konaklama vergisini siz beyan edersiniz.';
}

/** y8: the example in short lines; the long sentences go behind "Nasıl hesaplanır?". */
export function hotelNightShortLines(rate: number): string[] {
  const e = hotelNightExample(rate);
  return [
    `Misafir öder: ${TL(e.price)}`,
    `Waylo alır: ${TL(e.commission)} (${percentText(rate)})`,
    `Vergi için ayrılır: ${TL(e.withheld)} (stopaj)`,
    `Size gelir: ${TL(e.arrives)} (stopaj muafiyetiniz varsa ${TL(e.arrivesExempt)})`,
  ];
}

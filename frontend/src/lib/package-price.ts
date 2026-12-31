/**
 * D118 price line of a package card (CURATED-PACKAGES-CONTRACT 7): the cheapest run of `nights` consecutive available
 * nights of the hotel calendar (2 adults) inside the check-in window of the package. Same logic as
 * mobile/src/features/packages/packagePrice.ts; keep the two in step. No imports, so test/package-price.test.mjs can
 * transpile this file on its own. Transport and car prices are never part of it.
 */

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export interface PriceDay { date: string; available: boolean; price: { amount: number; currency: string } | null }
export interface StayPrice { total: number; currency: string; checkIn: string }

/** The card asks the calendar for 60 days from today with 2 adults. */
export const CARD_CALENDAR_DAYS = 60;
export const CARD_ADULTS = 2;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** ISO date plus n days (UTC calendar arithmetic), null for a malformed date. */
export function addDays(iso: string, n: number): string | null {
  const m = ISO.exec(iso);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  return d.toISOString().slice(0, 10);
}

/** Today as the Europe/Istanbul calendar day, whatever the device time zone is. */
export function istanbulToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * Cheapest stay of `nights` nights whose check-in is inside [startFrom, startTo] (null = open) and not before `today`.
 * Every night must be an available calendar day with a price in one currency. Null when there is no complete run.
 */
export function cheapestStay(
  days: PriceDay[] | null | undefined,
  nights: number,
  window: { startFrom: string | null; startTo: string | null } | null | undefined,
  today: string,
): StayPrice | null {
  if (!days || days.length === 0 || !Number.isInteger(nights) || nights < 1) return null;
  const byDate = new Map(days.map((d) => [d.date, d]));
  const from = window?.startFrom && window.startFrom > today ? window.startFrom : today;
  const to = window?.startTo ?? null;
  let best: StayPrice | null = null;
  for (const day of days) {
    if (day.date < from || (to !== null && day.date > to)) continue;
    let total = 0;
    let currency: string | null = null;
    let ok = true;
    for (let i = 0; i < nights && ok; i++) {
      const date = addDays(day.date, i);
      const night = date ? byDate.get(date) : undefined;
      if (!night || !night.available || !night.price || !Number.isFinite(night.price.amount)) { ok = false; break; }
      if (currency === null) currency = night.price.currency;
      else if (currency !== night.price.currency) ok = false;
      total += night.price.amount;
    }
    if (ok && currency !== null && (best === null || total < best.total)) best = { total, currency, checkIn: day.date };
  }
  return best;
}

/** "2 yetişkin · 3 gece konaklama 4.500 TL'den", null without a price. TRY is written TL. */
export function priceLineText(stay: StayPrice | null, nights: number, t: TFn = trT, locale = 'tr-TR'): string | null {
  if (!stay) return null;
  const amount = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(stay.total));
  const unit = stay.currency === 'TRY' ? 'TL' : stay.currency;
  return `${t('{count} yetişkin', { count: CARD_ADULTS })} · ${t("{count} gece konaklama {price}'den", { count: nights, price: `${amount} ${unit}` })}`;
}

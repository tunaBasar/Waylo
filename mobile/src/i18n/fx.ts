// DECISIONS-3112-CONTRACT 9.2: the lira amount first, "yaklaşık € 65" next to it. The payment is always in lira.
// Byte-identical twins: frontend/src/lib/fx.ts and mobile/src/i18n/fx.ts (a test compares them). Change both together.

export type DisplayCurrency = 'TRY' | 'EUR' | 'USD' | 'GBP';
export const DISPLAY_CURRENCIES: readonly DisplayCurrency[] = ['TRY', 'EUR', 'USD', 'GBP'];
export const CURRENCY_COOKIE = 'waylo_currency';
export const CURRENCY_STORAGE_KEY = CURRENCY_COOKIE;
/** A TCMB rate older than this many calendar days (Istanbul) shows no foreign amount; same limit as the server. */
export const FX_MAX_AGE_DAYS = 4;

/** One rate of GET /api/fx-rates: lira for one unit, TCMB date "YYYY-MM-DD". */
export type FxRate = { currency: string; tryPerUnit: number | string; date: string };

const SYMBOL: Record<Exclude<DisplayCurrency, 'TRY'>, string> = { EUR: '€', USD: '$', GBP: '£' };

/** A stored value; unknown gives TRY (no foreign amount). */
export function parseCurrency(raw: string | null | undefined): DisplayCurrency {
  const v = (raw ?? '').trim().toUpperCase();
  return v === 'EUR' || v === 'USD' || v === 'GBP' ? v : 'TRY';
}

/** Today in Istanbul as "YYYY-MM-DD". */
export function istanbulToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function dayNumber(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

/** The usable rate for the currency, or null when it is missing, invalid, from the future or older than the limit. */
export function usableRate(rates: readonly FxRate[] | null | undefined, currency: DisplayCurrency, today: string): number | null {
  if (currency === 'TRY' || !rates) return null;
  const r = rates.find(x => x.currency === currency);
  if (!r) return null;
  const rate = Number(r.tryPerUnit);
  const d = dayNumber(r.date);
  const t = dayNumber(today);
  if (!Number.isFinite(rate) || rate <= 0 || d == null || t == null) return null;
  const age = t - d;
  return age >= 0 && age <= FX_MAX_AGE_DAYS ? rate : null;
}

/**
 * The foreign amount as "€ 65" (whole units, rounded; below one unit one decimal), or null when no foreign amount may
 * be shown. Never a payment amount: the screens put the lira amount first and this text after it.
 */
export function foreignAmount(tryAmount: number | null | undefined, currency: DisplayCurrency,
  rates: readonly FxRate[] | null | undefined, today: string, locale: string): string | null {
  if (tryAmount == null || !Number.isFinite(tryAmount) || tryAmount <= 0 || currency === 'TRY') return null;
  const rate = usableRate(rates, currency, today);
  if (rate == null) return null;
  const value = tryAmount / rate;
  const digits = value < 1 ? 1 : 0;
  const n = new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  return `${SYMBOL[currency]} ${n}`;
}

/**
 * Web /hotels landing and dated result price lines (SEARCH-DISCOVERY-CONTRACT.md sections 20.3, 21.2).
 * Pure helpers, no imports, so node tests can load this file directly.
 */

export const LANDING_EMPTY_TEXT = 'Şu an satışta otel yok.';
export const LANDING_OCCUPANCY_TEXT = '2 kişi, 1 gece';

/**
 * Query of the landing list: no city, next 30 days, 50 cards, cheapest first, priced for the party of the form
 * (persona: the list asked for 2 adults while the customer had chosen 1, so the card and the hotel page disagreed).
 */
export function landingDiscoverQuery(adults = 2, childrenAges: readonly number[] = []): string {
  const q = new URLSearchParams({ adults: String(Math.max(1, adults)), days: '30', size: '50', sort: 'price' });
  for (const a of childrenAges) q.append('childrenAges', String(a));
  return q.toString();
}

/** What an undated card's nightly price means: "1 kişi, 1 gece · önümüzdeki 30 günün en düşüğü". */
export function landingNightlyMeaning(adults: number, children: number, t: (s: string, v?: Record<string, string | number>) => string = (s, v) => s.replace(/\{(\w+)\}/g, (a, k) => (v && k in v ? String(v[k]) : a))): string {
  return t('{count} kişi, 1 gece · önümüzdeki 30 günün en düşüğü', { count: Math.max(1, adults) + Math.max(0, children) });
}

/** "₺1.250,00", identical to formatCurrency in utils.ts; grouping of `locale`. */
export function landingMoney(amount: number, currency = 'TRY', locale = 'tr-TR'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(amount);
}

/** "Gecelik 1.250,00 TL'den baslayan" or null without a price. */
export function landingFromText(fromPrice: { amount: number; currency: string } | null | undefined): string | null {
  return fromPrice ? `Gecelik ${landingMoney(fromPrice.amount, fromPrice.currency)}'den başlayan` : null;
}

export interface CheapestOffer {
  totalAmount: number;
  currency: string;
  nights: number;
  roomTypeName?: string;
  ratePlanName?: string;
  mealPlan?: string;
  cancellationPolicy?: string;
  freeCancellationDaysBefore?: number | null;
}

/** "2 gece, toplam 5.200,00 TL" for a dated result card. */
export function stayPriceText(o: Pick<CheapestOffer, 'nights' | 'totalAmount' | 'currency'>): string {
  return `${o.nights} gece, toplam ${landingMoney(o.totalAmount, o.currency)}`;
}

/** "10.12.2026" from an ISO "2026-12-10" by string split only (no Date). Non-ISO input is returned unchanged. */
export function isoDateTr(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

/** "4,0 / 5 (1 degerlendirme)" for a card, or null when there are no reviews. */
export function cardScoreText(averageScore: number | null | undefined, reviewCount: number | null | undefined): string | null {
  if (averageScore == null || !reviewCount || reviewCount <= 0) return null;
  return `${averageScore.toFixed(1).replace('.', ',')} / 5 (${reviewCount} değerlendirme)`;
}

/** Meal plan label and policy text under the price; labels and policy function are passed in. */
export function offerBadgeTexts(
  o: CheapestOffer,
  checkIn: string,
  mealLabels: Record<string, string>,
  policyText: (policy: string | null | undefined, days: number | null | undefined, checkIn: string) => string,
): { meal: string | null; policy: string } {
  return {
    meal: o.mealPlan ? mealLabels[o.mealPlan] ?? null : null,
    policy: policyText(o.cancellationPolicy, o.freeCancellationDaysBefore, checkIn),
  };
}
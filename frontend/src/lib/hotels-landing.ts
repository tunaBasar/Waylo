/**
 * Web /hotels landing and dated result price lines (SEARCH-DISCOVERY-CONTRACT.md sections 20.3, 21.2).
 * Pure helpers, no imports, so node tests can load this file directly.
 */

export const LANDING_EMPTY_TEXT = 'Su an satista otel yok.';
export const LANDING_OCCUPANCY_TEXT = '2 kisi, 1 gece';

/** Query of the landing list: no city, 2 adults, next 30 days, 50 cards, cheapest first. */
export function landingDiscoverQuery(): string {
  return new URLSearchParams({ adults: '2', days: '30', size: '50', sort: 'price' }).toString();
}

/** "₺1.250,00", identical to formatCurrency in utils.ts. */
export function landingMoney(amount: number, currency = 'TRY'): string {
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(amount);
}

/** "Gecelik 1.250,00 TL'den baslayan" or null without a price. */
export function landingFromText(fromPrice: { amount: number; currency: string } | null | undefined): string | null {
  return fromPrice ? `Gecelik ${landingMoney(fromPrice.amount, fromPrice.currency)}'den baslayan` : null;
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

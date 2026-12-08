/**
 * Cart "Puanlarımı kullan" cap (LOYALTY-CONTRACT.md 3.1), same as web lib/cart-points.ts: the server caps points against
 * the order total AFTER the promo discount, so the cart asks pricing for the discount and crm for the cap. Pure.
 */
export interface PointsQuote { balance: number; maxPoints: number; maxDiscount: number; currency: string }

const PRICING_VERTICAL: Record<string, string> = { HOTEL: 'OTEL', CAR: 'ARAÇ', FLIGHT: 'UÇUŞ', BUS: 'OTOBÜS' };

export function pricingVertical(cartVertical: string): string | null {
  return PRICING_VERTICAL[cartVertical] ?? null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function sumDiscounts(lines: readonly { amount: number }[] | null | undefined): number {
  return round2((lines ?? []).reduce((s, l) => s + (Number.isFinite(l.amount) ? l.amount : 0), 0));
}

export function eligibleTotal(fare: number, promoDiscount: number): number {
  return Math.max(0, round2(fare - Math.max(0, promoDiscount)));
}

export function pointsFromQuote(quote: PointsQuote | null, eligible: number, on: boolean) {
  if (!on || !quote) return { points: 0, discount: 0, newTotal: round2(eligible) };
  const capped = Math.max(0, Math.min(Math.floor(quote.maxPoints), Math.floor(quote.balance)));
  const points = capped - (capped % 100);
  const discount = points / 100;
  return { points, discount, newTotal: round2(eligible - discount) };
}

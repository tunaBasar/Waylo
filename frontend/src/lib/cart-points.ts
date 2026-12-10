/**
 * Cart "Puanlarımı kullan" cap (LOYALTY-CONTRACT.md 3.1): the server caps points against the order total AFTER the promo
 * discount, so the cart asks pricing for the discount and crm (/me/loyalty/quote) for the cap. Pure and import-free so
 * node tests can load it; the fetches live in the cart screens.
 */
export interface PointsQuote { balance: number; maxPoints: number; maxDiscount: number; currency: string }
/** GET /api/open-tickets/me (pricing OpenTicketService.OpenTicket). */
export interface OpenTicketCoupon { code: string; amount: number; currency: string; validUntil: string | null; used: boolean }

const PRICING_VERTICAL: Record<string, string> = { HOTEL: 'OTEL', CAR: 'ARAÇ', FLIGHT: 'UÇUŞ', BUS: 'OTOBÜS' };

/** Cart vertical -> pricing-service vertical name, null for an unknown one. */
export function pricingVertical(cartVertical: string): string | null {
  return PRICING_VERTICAL[cartVertical] ?? null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function sumDiscounts(lines: readonly { amount: number }[] | null | undefined): number {
  return round2((lines ?? []).reduce((s, l) => s + (Number.isFinite(l.amount) ? l.amount : 0), 0));
}

/**
 * The part of one item's price that the server leaves out of the point cap base (LoyaltySplit.eligible in package-booking):
 * the whole net of an item whose discount is PARTNER-funded, an item with nothing left to pay, else the discount itself.
 * The flight service fee is not part of an item amount, so it never enters the base. Subtract the sum from the TRY fare.
 */
export function ineligibleShare(gross: number, lines: readonly { amount: number; fundedBy?: string | null }[] | null | undefined): number {
  const discount = Math.max(0, sumDiscounts(lines));
  const net = round2(gross - discount);
  const fundedBy = discount > 0 ? (lines ?? []).find(l => l.fundedBy)?.fundedBy ?? null : null;
  const eligible = net > 0 && (fundedBy === null || fundedBy === 'PLATFORM');
  return eligible ? discount : round2(gross);
}

/**
 * A promo code applies once, on the first item that accepts it (package-booking priceAll). `items` are the TRY cart items in
 * cart order with their promo preview lines (null = preview failed or not asked). An open-ticket `coupon` (personal, fixed,
 * PLATFORM-funded, bus only, capped at the price) lands on the first BUS item; its preview is not used because the preview
 * does not look the code up. Returns what to subtract from the TRY fare to get the point cap base.
 */
export function promoExcluded(
  items: readonly { vertical: string; gross: number; lines: readonly { amount: number; fundedBy?: string | null }[] | null }[],
  coupon: { amount: number } | null,
): number {
  if (coupon) {
    const bus = items.find(i => i.vertical === 'BUS');
    if (!bus) return 0;
    return ineligibleShare(bus.gross, [{ amount: Math.min(Math.max(0, coupon.amount), bus.gross), fundedBy: 'PLATFORM' }]);
  }
  const hit = items.find(i => sumDiscounts(i.lines) > 0);
  return hit ? ineligibleShare(hit.gross, hit.lines) : 0;
}

/** The customer's own unused, unexpired open-ticket coupon with this (already normalised) code, else null. */
export function findOpenTicket<T extends { code: string; amount: number; used: boolean; validUntil?: string | null }>(
  list: readonly T[] | null | undefined, code: string, nowMs: number,
): T | null {
  const wanted = code.trim().toUpperCase();
  if (!wanted) return null;
  return (list ?? []).find(t => {
    if (t.used || t.code.toUpperCase() !== wanted) return false;
    const until = t.validUntil ? Date.parse(t.validUntil) : NaN;
    return Number.isNaN(until) || until > nowMs;
  }) ?? null;
}

/** Order total after the promo discount (never below 0): the amount the point cap is computed from. */
export function eligibleTotal(fare: number, promoDiscount: number): number {
  return Math.max(0, round2(fare - Math.max(0, promoDiscount)));
}

/** Points from the quote: whole 100-point steps, never above the quote's cap or the balance. */
export function pointsFromQuote(quote: PointsQuote | null, eligible: number, on: boolean) {
  if (!on || !quote) return { points: 0, discount: 0, newTotal: round2(eligible) };
  const capped = Math.max(0, Math.min(Math.floor(quote.maxPoints), Math.floor(quote.balance)));
  const points = capped - (capped % 100);
  const discount = points / 100;
  return { points, discount, newTotal: round2(eligible - discount) };
}

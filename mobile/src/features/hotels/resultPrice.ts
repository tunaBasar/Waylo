import type { CheapestOffer } from '@/api';
import { mealPlanText, money, offerPolicyText } from '@/features/format';

export interface ResultPriceInfo { line: string; lead: string; amount: string; badges: string[] }

/** Price line and badges of a dated hotel search result, or null for a result without cheapestOffer. */
export function resultPriceInfo(offer: CheapestOffer | null | undefined, checkIn: string, now?: Date): ResultPriceInfo | null {
  if (!offer) return null;
  const badges: string[] = [];
  if (offer.mealPlan) badges.push(mealPlanText(offer.mealPlan));
  badges.push(offerPolicyText(offer.cancellationPolicy, offer.freeCancellationDaysBefore, checkIn, now));
  const lead = `${offer.nights} gece, toplam`;
  const amount = money(offer.totalAmount, offer.currency);
  return { line: `${lead} ${amount}`, lead, amount, badges };
}

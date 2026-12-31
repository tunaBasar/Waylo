import type { CheapestOffer } from '@/api';
import { mealPlanText, money, offerPolicyText } from '@/features/format';

export interface ResultPriceInfo { line: string; lead: string; amount: string; badges: string[] }

type PriceT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: PriceT = (text, values) => text.replace(/\{(\w+)\}/g, (all, name: string) => (values && name in values ? String(values[name]) : all));

const FREE_UNTIL = ' gün sonuna kadar ücretsiz iptal';

/** The policy text of features/format in the language: fixed sentences are keys, the dated one keeps its date. */
export function policyInLanguage(policy: string, t: PriceT = trT): string {
  if (policy.endsWith(FREE_UNTIL)) return t('{date} gün sonuna kadar ücretsiz iptal', { date: policy.slice(0, -FREE_UNTIL.length) });
  return t(policy);
}

/** Price line and badges of a dated hotel search result, or null for a result without cheapestOffer. */
export function resultPriceInfo(offer: CheapestOffer | null | undefined, checkIn: string, now?: Date, locale = 'tr-TR', t: PriceT = trT): ResultPriceInfo | null {
  if (!offer) return null;
  const badges: string[] = [];
  if (offer.mealPlan) badges.push(t(mealPlanText(offer.mealPlan)));
  badges.push(policyInLanguage(offerPolicyText(offer.cancellationPolicy, offer.freeCancellationDaysBefore, checkIn, now), t));
  const lead = t('{count} gece, toplam', { count: offer.nights });
  const amount = locale === 'tr-TR' ? money(offer.totalAmount, offer.currency)
    : new Intl.NumberFormat(locale, { style: 'currency', currency: offer.currency, currencyDisplay: 'narrowSymbol' }).format(offer.totalAmount);
  return { line: `${lead} ${amount}`, lead, amount, badges };
}

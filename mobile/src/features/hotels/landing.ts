import { money } from '@/features/format';
import type { DiscoverQuery } from '@/features/hotels/api';

/** Hotels on sale before a search: any city, 2 adults, next 30 days, cheapest first, at most 10. */
export const LANDING_QUERY: DiscoverQuery = { adults: 2, page: 0, size: 10, sort: 'price', days: 30 };

export const LANDING_STAY_TEXT = '2 kişi, 1 gece';

/** Same shape as TFn of i18n/i18n, local. Turkish default. */
type LandingT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: LandingT = (text, values) => text.replace(/\{(\w+)\}/g, (all, name: string) => (values && name in values ? String(values[name]) : all));
const localMoney = (v: number, currency: string, locale: string) =>
  (locale === 'tr-TR' ? money(v, currency) : new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(v));

export function landingPriceText(price: { amount: number; currency: string }, locale = 'tr-TR', t: LandingT = trT): string {
  return t("Gecelik {price}'den başlayan", { price: localMoney(price.amount, price.currency, locale) });
}

export function landingCardLabel(h: { name: string; city: string; fromPrice: { amount: number; currency: string } }, locale = 'tr-TR', t: LandingT = trT): string {
  return t("{name}, {city}, gecelik {price}'den başlayan", { name: h.name, city: h.city, price: localMoney(h.fromPrice.amount, h.fromPrice.currency, locale) });
}

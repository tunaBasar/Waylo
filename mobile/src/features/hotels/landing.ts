import { money } from '@/features/format';
import type { DiscoverQuery } from '@/features/hotels/api';

/** Hotels on sale before a search: any city, 2 adults, next 30 days, cheapest first, at most 10. */
export const LANDING_QUERY: DiscoverQuery = { adults: 2, page: 0, size: 10, sort: 'price', days: 30 };

export const LANDING_STAY_TEXT = '2 kişi, 1 gece';

export function landingPriceText(price: { amount: number; currency: string }): string {
  return `Gecelik ${money(price.amount, price.currency)}'den başlayan`;
}

export function landingCardLabel(h: { name: string; city: string; fromPrice: { amount: number; currency: string } }): string {
  return `${h.name}, ${h.city}, gecelik ${money(h.fromPrice.amount, h.fromPrice.currency)}'den başlayan`;
}

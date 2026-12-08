import { api } from '@/api';
import type { LoyaltyEntry, MyLoyalty } from './rules';
import type { PointsQuote } from './cartPoints';

/** LOYALTY-CONTRACT.md 5: own balance/history and the entries of one order (crm-service). */
export const loyaltyApi = {
  mine: (size = 20) => api.get<MyLoyalty>(`/api/customers/me/loyalty?size=${size}`),
  forOrder: (orderId: string) => api.get<LoyaltyEntry[]>(`/api/customers/me/loyalty/orders/${encodeURIComponent(orderId)}`),
  /** What the caller may use on an order of this total (after other discounts). */
  quote: (total: number, currency = 'TRY') => api.get<PointsQuote>(`/api/customers/me/loyalty/quote?total=${total}&currency=${currency}`),
};

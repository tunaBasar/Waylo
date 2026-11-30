import { api } from '@/api';
import type { PriceAlert, PriceAlertRequest } from './helpers';

export const priceAlertsApi = {
  list: () => api.get<PriceAlert[]>('/api/price-alerts'),
  create: (r: PriceAlertRequest) => api.post<PriceAlert>('/api/price-alerts', r),
  remove: (id: string) => api.del<void>(`/api/price-alerts/${encodeURIComponent(id)}`),
};

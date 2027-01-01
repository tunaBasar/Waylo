import { api } from '@/api';
import type { SpecialDraft, SpecialRequestView } from './specialRequests';

const e = encodeURIComponent;

/** D129 (SPECIAL-REQUESTS-CONTRACT.md 2): same calls as the web's specialRequestsApi, customer side only. */
export const specialRequestsApi = {
  put: (orderId: string, itemId: string, d: SpecialDraft & { leadFirstName?: string; leadLastName?: string }) =>
    api.put<SpecialRequestView | null>(`/api/orders/${e(orderId)}/items/${e(itemId)}/special-request`, d),
  forOrder: (orderId: string) => api.get<SpecialRequestView[]>(`/api/orders/${e(orderId)}/special-requests`),
};

/** After the order exists: sends every draft, never throws; false when one failed (the order screen asks again). */
export async function sendSpecialRequests(orderId: string, targets: { itemId: string; draft: SpecialDraft }[]): Promise<boolean> {
  let ok = true;
  for (const x of targets) {
    try { await specialRequestsApi.put(orderId, x.itemId, x.draft); } catch { ok = false; }
  }
  return ok;
}

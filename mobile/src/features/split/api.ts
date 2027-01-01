import { api, ApiError, type Friend, type ConsentRequest, type FriendRequests, type ShareIntent, type SplitInvitation, type SplitView } from '@/api';

const e = encodeURIComponent;
const sp = (orderId: string) => `/api/orders/${e(orderId)}/split`;
const sh = (orderId: string, shareId: string) => `${sp(orderId)}/shares/${e(shareId)}`;

export const friendsApi = {
  request: (email: string) => api.post<unknown>('/api/friends/requests', { email: email.trim() }),
  list: () => api.get<Friend[]>('/api/friends'),
  requests: () => api.get<FriendRequests>('/api/friends/requests'),
  accept: (id: string) => api.post(`/api/friends/requests/${e(id)}/accept`, {}),
  decline: (id: string) => api.post(`/api/friends/requests/${e(id)}/decline`, {}),
  remove: (userId: string) => api.del(`/api/friends/${e(userId)}`),
};

export const splitApi = {
  start: (orderId: string, participantIds: string[], ownerParts = 1, parts: Record<string, number> = {}) => api.post<SplitView>(sp(orderId),
    ownerParts === 1 && Object.values(parts).every((p) => p === 1) ? { participantIds } : { participantIds, ownerParts, parts }),
  /** Null when the order is not split (404). */
  async get(orderId: string): Promise<SplitView | null> {
    try { return await api.get<SplitView>(sp(orderId)); }
    catch (err) { if (err instanceof ApiError && err.status === 404) return null; throw err; }
  },
  invitations: () => api.get<SplitInvitation[]>('/api/split-invitations'),
  accept: (orderId: string, shareId: string) => api.post(`${sh(orderId, shareId)}/accept`, {}),
  decline: (orderId: string, shareId: string) => api.post(`${sh(orderId, shareId)}/decline`, {}),
  reassign: (orderId: string, shareId: string, participantId: string) => api.post(`${sh(orderId, shareId)}/reassign`, { participantId }),
  cancel: (orderId: string) => api.post(`${sp(orderId)}/cancel`, {}),
  requestConsent: (orderId: string, shareId: string) => api.post<ConsentRequest>(`${sh(orderId, shareId)}/consent-requests`, {}),
  paymentIntent: (orderId: string, shareId: string, consentCode?: string) =>
    api.post<ShareIntent>(`${sh(orderId, shareId)}/payment-intent`, consentCode ? { consentCode: consentCode.trim() } : {}),
};

/** Creates the share intent and confirms it with the TEST provider (same sandbox as the whole-order payment). A HOSTED_PAGE intent is not confirmed: its id is returned for the hosted payment. */
export async function payShareSandbox(orderId: string, shareId: string, consentCode?: string): Promise<string | null> {
  const intent = await splitApi.paymentIntent(orderId, shareId, consentCode);
  if (intent.checkoutMode === 'HOSTED_PAGE') return intent.intentId;
  await api.post(`/api/payments/intents/${e(intent.intentId)}/confirm`, { paymentToken: 'TEST_OK' });
  return null;
}

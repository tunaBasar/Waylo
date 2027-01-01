import { api, type CancellationPreview, type CartItem, type Order, type PaymentIntent, type Voucher } from '@/api';
import { LOCK_EXPIRED_TEXT, checkoutErrorSentence } from './checkoutErrors';
import { toPackageRequest } from '@/features/cart/CartContext';
import { flightErrorText } from '@/features/flights/passengers';
import { loyaltyErrorMessage } from '@/features/loyalty/rules';
import { PACKAGE_UNAVAILABLE_TEXT, type PackageTag } from '@/features/packages/curatedPackages';

const e = encodeURIComponent;

export const ordersApi = {
  list: () => api.get<Order[]>('/api/orders'),
  get: (id: string) => api.get<Order>(`/api/orders/${e(id)}`),
  vouchers: (id: string) => api.get<Voucher[]>(`/api/orders/${e(id)}/vouchers`),
  /** y10-3: plates of the bus items, only from 24 hours before the departure */
  busPlates: (id: string) => api.get<{ orderItemId: string; plate: string; readAt: string }[]>(`/api/orders/${e(id)}/bus-plates`),
  cancelPreview: (id: string) => api.get<CancellationPreview>(`/api/orders/${e(id)}/cancellation-preview`),
  cancel: (id: string) => api.post(`/api/orders/${e(id)}/cancel`, {}),
  /** HOTEL, CAR and BUS item cancel (ITEM-CANCEL-CONTRACT 1): the quote has no quoteId, the cancel needs no body. */
  itemCancelQuote: (id: string, itemId: string) => api.get<{ quoteId: string | null; refundTry: number; refundTo: string; payerRefunds?: { userId: string; displayName?: string | null; amount: number }[] | null }>(`/api/orders/${e(id)}/items/${e(itemId)}/cancel-quote`),
  itemCancel: (id: string, itemId: string) => api.post(`/api/orders/${e(id)}/items/${e(itemId)}/cancel`, {}),
  createPackage: (items: CartItem[], promo?: string, guest?: { firstName?: string | null; lastName?: string | null } | null, loyaltyPoints = 0, tag: PackageTag | null = null) =>
    api.post<{ id: string; items?: { id: string; vertical: string }[] }>('/api/orders/package', {
      ...toPackageRequest(items, promo, guest ?? undefined, tag),
      ...(loyaltyPoints > 0 ? { loyaltyPoints } : {}), // LOYALTY 3.2 "Puanlarımı kullan"
    }),
  createIntent: (orderId: string) => api.post<PaymentIntent>(`/api/payments/orders/${e(orderId)}/intent`, {}),
  confirmIntent: (intentId: string, paymentToken: string) =>
    api.post<PaymentIntent>(`/api/payments/intents/${e(intentId)}/confirm`, { paymentToken }),
};

/** Sandbox payment. Returns the order as the backend sees it afterwards: callers must trust only order.status. */
export async function paySandbox(orderId: string, token: 'TEST_OK' | 'TEST_DECLINE' = 'TEST_OK'): Promise<Order> {
  const intent = await ordersApi.createIntent(orderId);
  await ordersApi.confirmIntent(intent.id, token);
  return ordersApi.get(orderId);
}

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;

export const CART_LOCK_EXPIRED_TEXT = LOCK_EXPIRED_TEXT;

/** Turkish checkout error; `where` = 'cart' for the cart checkout (422 = an item's price lock ran out). */
export function checkoutErrorMessage(err: { status?: number; code?: string | null; message?: string }, where: 'cart' | 'offer' = 'offer', t: TFn = (x) => x): string {
  return t(checkoutErrorTr(err, where));
}

function checkoutErrorTr(err: { status?: number; code?: string | null; message?: string }, _where: 'cart' | 'offer'): string {
  const flightText = flightErrorText(err.code);
  if (flightText) return flightText;
  if (err.code?.startsWith('LOYALTY_')) return loyaltyErrorMessage(err.code, err.message);
  if (err.code === 'PACKAGE_UNAVAILABLE') return PACKAGE_UNAVAILABLE_TEXT;
  if (err.code === 'ORDER_IS_SPLIT') return 'Bu sipariş bölüştürüldü, herkes kendi payını öder.';
  // i1: every known code its own sentence, an unknown one a neutral sentence (a 422 used to say "a price lock ran out",
  // also for PROMO_CODE_INVALID)
  return checkoutErrorSentence(err.code, err.status);
}

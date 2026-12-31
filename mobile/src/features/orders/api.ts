import { api, type CancellationPreview, type CartItem, type Order, type PaymentIntent, type Voucher } from '@/api';
import { toPackageRequest } from '@/features/cart/CartContext';
import { flightErrorText } from '@/features/flights/passengers';
import { loyaltyErrorMessage } from '@/features/loyalty/rules';
import { PACKAGE_UNAVAILABLE_TEXT, type PackageTag } from '@/features/packages/curatedPackages';

const e = encodeURIComponent;

export const ordersApi = {
  list: () => api.get<Order[]>('/api/orders'),
  get: (id: string) => api.get<Order>(`/api/orders/${e(id)}`),
  vouchers: (id: string) => api.get<Voucher[]>(`/api/orders/${e(id)}/vouchers`),
  cancelPreview: (id: string) => api.get<CancellationPreview>(`/api/orders/${e(id)}/cancellation-preview`),
  cancel: (id: string) => api.post(`/api/orders/${e(id)}/cancel`, {}),
  /** HOTEL, CAR and BUS item cancel (ITEM-CANCEL-CONTRACT 1): the quote has no quoteId, the cancel needs no body. */
  itemCancelQuote: (id: string, itemId: string) => api.get<{ quoteId: string | null; refundTry: number; refundTo: string; payerRefunds?: { userId: string; displayName?: string | null; amount: number }[] | null }>(`/api/orders/${e(id)}/items/${e(itemId)}/cancel-quote`),
  itemCancel: (id: string, itemId: string) => api.post(`/api/orders/${e(id)}/items/${e(itemId)}/cancel`, {}),
  createPackage: (items: CartItem[], promo?: string, guest?: { firstName?: string | null; lastName?: string | null } | null, loyaltyPoints = 0, tag: PackageTag | null = null) =>
    api.post<{ id: string }>('/api/orders/package', {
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

export const CART_LOCK_EXPIRED_TEXT = 'Sepetteki bir fiyat kilidinin süresi doldu. Ürünü kaldırıp yeniden seçin.';

/** Turkish checkout error; `where` = 'cart' for the cart checkout (422 = an item's price lock ran out). */
export function checkoutErrorMessage(err: { status?: number; code?: string | null; message?: string }, where: 'cart' | 'offer' = 'offer', t: TFn = (x) => x): string {
  return t(checkoutErrorTr(err, where));
}

function checkoutErrorTr(err: { status?: number; code?: string | null; message?: string }, where: 'cart' | 'offer'): string {
  const flightText = flightErrorText(err.code);
  if (flightText) return flightText;
  if (err.code?.startsWith('LOYALTY_')) return loyaltyErrorMessage(err.code, err.message);
  if (err.code === 'PACKAGE_UNAVAILABLE') return PACKAGE_UNAVAILABLE_TEXT;
  if (err.code === 'ADMIN_CANNOT_PURCHASE') return 'Platform yöneticisi hesabı ile satın alma yapılamaz.';
  if (err.code === 'COMMISSION_RATE_MISSING') return 'Bu ürün için satış henüz açık değil.';
  if (err.code === 'HOTEL_NOT_BOOKABLE') return 'Bu otel şu anda rezervasyona açık değil.';
  if (err.code === 'ORDER_IS_SPLIT') return 'Bu sipariş bölüştürüldü, herkes kendi payını öder.';
  if (err.status === 0) return 'Sunucuya bağlanılamıyor. Fiyat ve stok için internet gerekir.';
  if (err.status === 409) return 'Müsaitlik kalmadı.';
  // In the cart a 422 means a price lock (quote/offer) of an item ran out: the item has to be picked again.
  if (err.status === 422) return where === 'cart' ? CART_LOCK_EXPIRED_TEXT : 'Teklifin süresi dolmuş olabilir.';
  if (err.status === 503) return 'Bir servis şu an yanıt vermiyor, tekrar deneyin.';
  return err.message || 'İşlem başarısız.';
}

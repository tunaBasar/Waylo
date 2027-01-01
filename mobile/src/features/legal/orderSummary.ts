/**
 * Texts of the order summary above the acceptance box (foreign tourists i7, 01.01). Only what the order says: no new
 * promise. Import-free twins: frontend/src/lib/order-summary.ts and mobile/src/features/legal/orderSummary.ts.
 */
export const ORDER_SUMMARY_TEXTS = {
  title: 'Kısaca',
  seller: 'Satıcı: {name}',
  /** o3: a bus item names the carrier in the same sentence as the purchase page (bus.ts BUS_CARRIER_SENTENCE). */
  busCarrier: 'Taşıyıcı: {name}. Bileti Waylo aracılığıyla satın alıyorsunuz.',
  total: 'Toplam: {amount}',
  refund: 'İptal ederseniz iade, ödemeyi yaptığınız karta yapılır.',
  contact: 'Sorularınız için siparişin destek bölümünden bize yazın.',
  binding: 'Bağlayıcı olan Türkçe metindir.',
} as const;

export const ORDER_SUMMARY_KIND: Record<string, string> = { HOTEL: 'Otel', FLIGHT: 'Uçuş', BUS: 'Otobüs', CAR: 'Araç kiralama', TOUR: 'Paket tur' };

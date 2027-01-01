// CHANGE-DATE-CONTRACT (D138): "Tarihi değiştir" helpers. Import-free twin of mobile/src/features/orders/rebook.ts.

export interface RebookItem {
  vertical: string;
  hotelId?: string | null;
  adults?: number | null;
  childrenCount?: number | null;
  promoCode?: string | null;
}

export const REBOOK_VERTICALS = ['HOTEL', 'CAR', 'BUS'];

/** Search for the same product on another date. Hotel: the same hotel page; car and bus: their search. */
export function rebookSearchUrl(item: RebookItem): string {
  if (item.vertical === 'HOTEL' && item.hotelId) {
    const q = item.adults ? `?adults=${item.adults}` : '';
    return `/hotels/${encodeURIComponent(item.hotelId)}${q}`;
  }
  if (item.vertical === 'CAR') return '/vehicles';
  if (item.vertical === 'BUS') return '/bus';
  return '/support?topic=DATE_CHANGE';
}

export const DATE_CHANGE_REASON: Record<string, string> = {
  FLIGHT_OR_TOUR: 'Uçuş ve turlarda tarih değiştirilemez. Destek talebi açın.',
  SPLIT: 'Bölüşülen siparişte tarih değişikliği için destek talebi açın.',
  NOT_PAID: 'Tarih değişikliği ödenmiş siparişlerde yapılır.',
  CANCELLED: 'Bu kalem iptal edildi.',
  STARTED: 'Hizmet başladığı için tarih değiştirilemez.',
  NOT_CANCELLABLE: 'Bu kalemde tarih şu an değiştirilemez.',
  COST: 'Bu kalemin iptali şu an ücretli. Tarih değişikliği için destek talebi açın.',
};

export const DATE_CHANGE_STEPS = 'Önce yeni tarihte aynı ürünü ayırtıp ödersiniz, sonra eskisini iptal edersiniz. Eski rezervasyonunuz siz iptal edene kadar geçerli kalır.';
export const DATE_CHANGE_PROMO = 'İndirim kodu yeni rezervasyona taşınmaz.';
export const DATE_CHANGE_OLD_VALID = 'Eski rezervasyonunuz hâlâ geçerli.';
export const DATE_CHANGE_OVERLAP = 'Sonuç yoksa: eski rezervasyonunuz bu günlerde aynı odayı tutuyor olabilir.';
export const DATE_CHANGE_PAY_LINE = 'Yeni rezervasyon için {pay} ödersiniz, eskisi için {refund} kartınıza iade edilir.';
export const DATE_CHANGE_REFUND_LINE = 'Eski rezervasyon iptal edilince {refund} kartınıza iade edilir.';

/** The support topic for cost cases, flights and tours (crm V15, ox). */
export const DATE_CHANGE_SUPPORT_URL = '/support?topic=DATE_CHANGE';

export interface DateChangeOptions {
  orderId: string; itemId: string; vertical: string; eligible: boolean; reason: string | null;
  charged: number | null; refund: number | null; outcome: string | null; promoCode: string | null; openChangeId: string | null;
}

export interface DateChangeView {
  id: string; oldOrderId: string; oldItemId: string; newOrderId: string; status: string; newOrderPaid: boolean; createdAt: string;
}

/** Orders that may be linked as the new booking: own, not this one, open or paid, with an item of the same vertical. */
export function linkableOrders<O extends { id: string; status: string; items?: { vertical: string }[] | null }>(orders: O[], oldOrderId: string, vertical: string, taken: string[]): O[] {
  return orders.filter(o => o.id !== oldOrderId && (o.status === 'PENDING' || o.status === 'CONFIRMED')
    && !taken.includes(o.id) && (o.items ?? []).some(i => i.vertical === vertical));
}

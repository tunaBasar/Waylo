/** Turkish labels for order statuses, shared by the orders page and the customer home page. */
export const ORDER_STATUS_TEXT: Record<string, string> = {
  PENDING: 'Odeme bekleniyor',
  CONFIRMED: 'Onaylandi',
  CANCELLED: 'Iptal edildi',
  EXPIRED: 'Suresi doldu',
};

/** Returns the Turkish label for an order status, or the raw status when it is unknown. */
export function orderStatusText(status: string): string {
  return Object.prototype.hasOwnProperty.call(ORDER_STATUS_TEXT, status) ? ORDER_STATUS_TEXT[status] : status;
}

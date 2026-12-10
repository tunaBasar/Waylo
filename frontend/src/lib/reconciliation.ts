export type ReconciliationTone = 'success' | 'neutral' | 'warning';

export const RECONCILIATION_STATUS_LABEL: Record<string, string> = {
  ESCROW_REPAIRED: 'Escrow onarıldı',
  PROVIDER_CANCELLED: 'Ödeme iptal edildi',
  MANUAL_REVIEW: 'Manuel inceleme',
};

export const RECONCILIATION_STATUS_TONE: Record<string, ReconciliationTone> = {
  ESCROW_REPAIRED: 'success',
  PROVIDER_CANCELLED: 'neutral',
  MANUAL_REVIEW: 'warning',
};

export function reconciliationLabel(status: string): string {
  return RECONCILIATION_STATUS_LABEL[status] ?? status;
}

/** Payment intent statuses (payment-service PaymentIntentStatus) as shown in the reconciliation list. */
export const INTENT_STATUS_LABEL: Record<string, string> = {
  REQUIRES_PAYMENT: 'Ödeme bekleniyor',
  PROCESSING: 'İşleniyor',
  AUTHORIZED: 'Provizyon alındı',
  PARTIALLY_RELEASED: 'Kısmen aktarıldı',
  RELEASED: 'Aktarıldı',
  REFUNDED: 'İade edildi',
  PARTIALLY_REFUNDED: 'Kısmen iade edildi',
  FAILED: 'Başarısız',
  CANCELLED: 'İptal edildi',
};

/** Turkish label of a payment intent status; empty for a missing one, the raw value only for an unknown one. */
export function intentStatusText(status: string | null | undefined): string {
  if (!status) return '';
  return INTENT_STATUS_LABEL[status] ?? status;
}

export function reconciliationTone(status: string): ReconciliationTone {
  return RECONCILIATION_STATUS_TONE[status] ?? 'neutral';
}

export function reconciliationPath(status: string, page: number, size: number): string {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  params.set('page', String(page));
  params.set('size', String(size));
  return `/api/admin/payment-reconciliation?${params.toString()}`;
}

export function shortId(uuid: string): string {
  return uuid.slice(0, 8);
}

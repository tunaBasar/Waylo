import { api } from './api';

/** IYZICO-CONTRACT 3.1: TEST_BUTTONS keeps the sandbox buttons, HOSTED_PAGE sends the customer to the payment page. */
export type CheckoutMode = 'TEST_BUTTONS' | 'HOSTED_PAGE';

export interface CheckoutSession {
  intentId: string;
  orderId: string;
  sessionId: string;
  paymentPageUrl: string;
  expiresAt: string;
}

export interface BillingInfo { phone: string; address: string; city: string }
export type BillingField = keyof BillingInfo;

export const HOSTED_PAY_BUTTON = 'Güvenli ödemeye geç';
export const HOSTED_PAY_NOTE = "Kart bilgileriniz iyzico'nun güvenli ödeme sayfasında alınır, Waylo'ya iletilmez.";
export const BILLING_TITLE = 'Fatura bilgileri';
export const BILLING_REQUIRED_TEXT = 'Ödeme için fatura bilgileriniz gerekiyor.';

export const hostedPayApi = {
  mode: () => api.get<{ checkoutMode: CheckoutMode; provider?: string; testMode?: boolean }>('/api/payments/checkout-mode'),
  checkout: (intentId: string) =>
    api.post<CheckoutSession>(`/api/payments/intents/${encodeURIComponent(intentId)}/checkout`, { client: 'WEB' }),
  saveBilling: (b: BillingInfo) => api.put('/api/customers/me/billing', b),
};

const HOSTED_ERRORS_TR: Record<string, string> = {
  SUPPLIER_NOT_PAYABLE: 'Bu ürünün satıcısı ödeme almaya henüz hazır değil.',
  BILLING_INFO_REQUIRED: BILLING_REQUIRED_TEXT,
  AMOUNT_ABOVE_PROVIDER_LIMIT: 'Bu tutarda tek ödeme şu an alınamıyor, sepeti bölerek deneyin.',
  PROVIDER_UNAVAILABLE: 'Ödeme sağlayıcısına şu an ulaşılamıyor, birkaç dakika sonra tekrar deneyin.',
  CHECKOUT_REQUIRED: 'Ödeme başlatılamadı. Sayfayı yenileyip tekrar deneyin.',
  CHECKOUT_NOT_SUPPORTED: 'Ödeme başlatılamadı. Sayfayı yenileyip tekrar deneyin.',
};

type ErrLike = { status?: number; code?: string | null; message?: string; body?: Record<string, unknown> | null };

/** Customer text for a payment error (IYZICO-CONTRACT 6); a card failure keeps the provider's own Turkish message. */
export function hostedErrorText(e: ErrLike, fallback = 'Ödeme başlatılamadı.'): string {
  if (e.code && HOSTED_ERRORS_TR[e.code]) return HOSTED_ERRORS_TR[e.code];
  return e.message || fallback;
}

const BILLING_FIELDS: BillingField[] = ['phone', 'address', 'city'];

/** Fields named by a 422 BILLING_INFO_REQUIRED body ({ details: { missing: [...] } } or { missing: [...] }); empty means ask for all. */
export function missingBillingFields(e: ErrLike): BillingField[] {
  const details = e.body?.details as { missing?: unknown } | null | undefined;
  const raw = details?.missing ?? e.body?.missing;
  const list = Array.isArray(raw) ? raw.filter((x): x is BillingField => BILLING_FIELDS.includes(x as BillingField)) : [];
  return list.length > 0 ? list : BILLING_FIELDS;
}

export function isBillingRequired(e: ErrLike): boolean {
  return e.status === 422 && e.code === 'BILLING_INFO_REQUIRED';
}

/** Turkish mobile number to E.164 (+905XXXXXXXXX), or null when it is not one. */
export function normalizeGsm(raw: string): string | null {
  let d = raw.replace(/[\s()+\-.]/g, '');
  if (d.startsWith('0090')) d = d.slice(4);
  else if (d.startsWith('90') && d.length === 12) d = d.slice(2);
  else if (d.startsWith('0')) d = d.slice(1);
  return /^5\d{9}$/.test(d) ? `+90${d}` : null;
}

export type BillingErrors = Partial<Record<BillingField, string>>;

/** Validates only the asked fields; returns the values to send (phone normalised) and one message per bad field. */
export function validateBilling(
  input: { phone: string; address: string; city: string },
  fields: BillingField[] = BILLING_FIELDS,
): { values: Partial<BillingInfo>; errors: BillingErrors } {
  const values: Partial<BillingInfo> = {};
  const errors: BillingErrors = {};
  if (fields.includes('phone')) {
    const p = normalizeGsm(input.phone);
    if (p) values.phone = p; else errors.phone = 'Geçerli bir cep telefonu girin (5xx xxx xx xx).';
  }
  if (fields.includes('address')) {
    const a = input.address.trim();
    if (a.length >= 5 && a.length <= 255) values.address = a; else errors.address = 'Adres 5 ile 255 karakter arasında olmalı.';
  }
  if (fields.includes('city')) {
    const c = input.city.trim();
    if (c.length >= 2 && c.length <= 60) values.city = c; else errors.city = 'İl adını girin.';
  }
  return { values, errors };
}

export type ResultKind = 'success' | 'processing' | 'failed' | 'expired' | 'pending';

export const RESULT_TEXT = {
  success: 'Ödemeniz alındı',
  processing: 'Ödemeniz kontrol ediliyor. Sonucu birkaç dakika içinde burada ve e-postanızda görürsünüz.',
  expired: 'Rezervasyon süresi dolduğu için ödeme iptal edildi. Kartınızdan çekim yapıldıysa bankanıza göre birkaç iş günü içinde iade edilir.',
  pending: 'Ödeme sonucu bekleniyor…',
} as const;

export function failedText(reason?: string | null, t: (text: string, values?: Record<string, string>) => string = (x, v) => (v ? x.replace('{r}', v.r) : x)): string {
  const r = (reason ?? '').trim().replace(/[.\s]+$/, '');
  return r ? t('Ödeme tamamlanamadı: {r}. Tekrar deneyebilirsiniz.', { r }) : t('Ödeme tamamlanamadı. Tekrar deneyebilirsiniz.');
}

export interface PaymentSnapshot {
  intentStatus?: string | null;
  failureCode?: string | null;
  failureMessage?: string | null;
  orderStatus?: string | null;
}

/** State of the result page from the API (never from the return URL hint). */
export function resultKind(p: PaymentSnapshot): ResultKind {
  const s = p.intentStatus ?? '';
  if (s === 'AUTHORIZED' || s === 'CAPTURED' || p.orderStatus === 'CONFIRMED') return 'success';
  if (s === 'PROCESSING') return 'processing';
  if (s === 'FAILED' || s === 'CANCELLED') return p.failureCode === 'ORDER_EXPIRED_REFUNDED' || p.orderStatus === 'EXPIRED' ? 'expired' : 'failed';
  return 'pending';
}

/** After this many polls without an answer the page shows the "being checked" text instead of waiting forever. */
export const MAX_RESULT_POLLS = 10;
export const RESULT_POLL_MS = 2000;

export function isFinalResult(k: ResultKind): boolean {
  return k === 'success' || k === 'failed' || k === 'expired';
}

/** Reads the order id from the return URL query (?order=..), only as a pointer for the polling request. */
export function orderIdFromQuery(order: string | null | undefined): string | null {
  const v = (order ?? '').trim();
  return /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : null;
}

/**
 * Status request of the result page: the intent from the return query when there is one (a split share has no order level
 * intent), otherwise the order's payment. Null when the query carries neither.
 */
export function statusPath(intent: string | null | undefined, order: string | null | undefined): string | null {
  const i = orderIdFromQuery(intent);
  if (i) return `/api/payments/intents/${encodeURIComponent(i)}`;
  const o = orderIdFromQuery(order);
  return o ? `/api/payments/orders/${encodeURIComponent(o)}` : null;
}

/** Both endpoints: the order payment wraps the intent ({ intent }), the intent endpoint is the intent itself. */
export function snapshotOf(data: { intent?: unknown } | Record<string, unknown> | null | undefined): PaymentSnapshot {
  const raw = (data && 'intent' in data ? data.intent : data) as { status?: string; failureCode?: string | null; failureMessage?: string | null } | null | undefined;
  return { intentStatus: raw?.status, failureCode: raw?.failureCode, failureMessage: raw?.failureMessage };
}

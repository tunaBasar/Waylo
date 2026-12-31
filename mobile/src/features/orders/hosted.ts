import { api } from '@/api';

/** IYZICO-CONTRACT 3.1 and 3.6 (mobile): the same texts and rules as the web helper frontend/src/lib/hosted-pay.ts. */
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
/** Path of the return screen: Linking.createURL(RETURN_PATH) is sent to the backend as returnUrl. */
export const RETURN_PATH = 'odeme/sonuc';

const e = encodeURIComponent;

export const hostedApi = {
  mode: () => api.get<{ checkoutMode: CheckoutMode; provider?: string; testMode?: boolean }>('/api/payments/checkout-mode'),
  checkout: (intentId: string, returnUrl: string) =>
    api.post<CheckoutSession>(`/api/payments/intents/${e(intentId)}/checkout`, { client: 'MOBILE', returnUrl }),
  saveBilling: (b: BillingInfo) => api.put('/api/customers/me/billing', b),
  orderPayment: (orderId: string) => api.get<{ intent: { id: string; status: string; failureCode?: string | null; failureMessage?: string | null } | null }>(`/api/payments/orders/${e(orderId)}`),
  status: (path: string) => api.get<Record<string, unknown>>(path),
};

const HOSTED_ERRORS_TR: Record<string, string> = {
  SUPPLIER_NOT_PAYABLE: 'Bu ürünün satıcısı ödeme almaya henüz hazır değil.',
  BILLING_INFO_REQUIRED: 'Ödeme için fatura bilgileriniz gerekiyor.',
  AMOUNT_ABOVE_PROVIDER_LIMIT: 'Bu tutarda tek ödeme şu an alınamıyor, sepeti bölerek deneyin.',
  PROVIDER_UNAVAILABLE: 'Ödeme sağlayıcısına şu an ulaşılamıyor, birkaç dakika sonra tekrar deneyin.',
  CHECKOUT_REQUIRED: 'Ödeme başlatılamadı. Ekranı yenileyip tekrar deneyin.',
  CHECKOUT_NOT_SUPPORTED: 'Ödeme başlatılamadı. Ekranı yenileyip tekrar deneyin.',
};

type ErrLike = { status?: number; code?: string | null; message?: string; details?: Record<string, unknown> | null };

export function hostedErrorText(err: ErrLike, fallback = 'Ödeme başlatılamadı.'): string {
  if (err.code && HOSTED_ERRORS_TR[err.code]) return HOSTED_ERRORS_TR[err.code];
  return err.message || fallback;
}

export function isBillingRequired(err: ErrLike): boolean {
  return err.status === 422 && err.code === 'BILLING_INFO_REQUIRED';
}

const BILLING_FIELDS: BillingField[] = ['phone', 'address', 'city'];

export function missingBillingFields(err: ErrLike): BillingField[] {
  const nested = err.details?.details as { missing?: unknown } | undefined;
  const raw = err.details?.missing ?? nested?.missing;
  const list = Array.isArray(raw) ? raw.filter((x): x is BillingField => BILLING_FIELDS.includes(x as BillingField)) : [];
  return list.length > 0 ? list : BILLING_FIELDS;
}

export function normalizeGsm(raw: string): string | null {
  let d = raw.replace(/[\s()+\-.]/g, '');
  if (d.startsWith('0090')) d = d.slice(4);
  else if (d.startsWith('90') && d.length === 12) d = d.slice(2);
  else if (d.startsWith('0')) d = d.slice(1);
  return /^5\d{9}$/.test(d) ? `+90${d}` : null;
}

export type BillingErrors = Partial<Record<BillingField, string>>;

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

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fillT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export function failedText(reason?: string | null, t: TFn = fillT): string {
  const r = (reason ?? '').trim().replace(/[.\s]+$/, '');
  return r ? t('Ödeme tamamlanamadı: {r}. Tekrar deneyebilirsiniz.', { r }) : t('Ödeme tamamlanamadı. Tekrar deneyebilirsiniz.');
}

export interface PaymentSnapshot {
  intentStatus?: string | null;
  failureCode?: string | null;
  failureMessage?: string | null;
  orderStatus?: string | null;
}

export function resultKind(p: PaymentSnapshot): ResultKind {
  const s = p.intentStatus ?? '';
  if (s === 'AUTHORIZED' || s === 'CAPTURED' || p.orderStatus === 'CONFIRMED') return 'success';
  if (s === 'PROCESSING') return 'processing';
  if (s === 'FAILED' || s === 'CANCELLED') return p.failureCode === 'ORDER_EXPIRED_REFUNDED' || p.orderStatus === 'EXPIRED' ? 'expired' : 'failed';
  return 'pending';
}

export function resultText(kind: ResultKind, failureMessage?: string | null, t: TFn = fillT): string {
  return kind === 'failed' ? failedText(failureMessage, t) : t(RESULT_TEXT[kind]);
}

export const MAX_RESULT_POLLS = 10;
export const RESULT_POLL_MS = 2000;

/** expo-web-browser answer of openAuthSessionAsync: only a dismissed or cancelled window means the customer left early. */
export function leftEarly(resultType: string): boolean {
  return resultType === 'cancel' || resultType === 'dismiss';
}

const SAFE_ID = /^[A-Za-z0-9-]{8,64}$/;

/** Status request of the result screen: the intent from the return query when present (a split share has no order level intent), else the order's payment. */
export function statusPath(intent: string | null | undefined, order: string | null | undefined): string | null {
  const i = (intent ?? '').trim();
  if (SAFE_ID.test(i)) return `/api/payments/intents/${encodeURIComponent(i)}`;
  const o = (order ?? '').trim();
  return SAFE_ID.test(o) ? `/api/payments/orders/${encodeURIComponent(o)}` : null;
}

/** Both endpoints: the order payment wraps the intent ({ intent }), the intent endpoint is the intent itself. */
export function snapshotOf(data: { intent?: unknown } | Record<string, unknown> | null | undefined): PaymentSnapshot {
  const raw = (data && 'intent' in data ? data.intent : data) as { status?: string; failureCode?: string | null; failureMessage?: string | null } | null | undefined;
  return { intentStatus: raw?.status, failureCode: raw?.failureCode, failureMessage: raw?.failureMessage };
}

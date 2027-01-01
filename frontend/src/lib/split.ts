import { api } from './api';

export type SplitStatus = 'OPEN' | 'COMPLETED' | 'EXPIRED' | 'CANCELLED';
export type ShareStatus = 'INVITED' | 'ACCEPTED' | 'DECLINED' | 'PAID' | 'REFUNDED';

export interface SplitShare {
  shareId: string;
  participantId: string;
  displayName: string;
  amount: number;
  currency: string;
  status: ShareStatus;
  paidByDisplayName: string | null;
  paidAt: string | null;
  /** D145: how many people this share pays for (1 = one person). */
  parts?: number;
}

export interface SplitView {
  orderId: string;
  status: SplitStatus;
  ownerId: string;
  ownerDisplayName: string | null;
  deadlineAt: string;
  myShareId: string | null;
  currency: string;
  totalAmount: number;
  shares: SplitShare[];
}

export interface SplitInvitation {
  orderId: string;
  ownerDisplayName: string;
  items: string[];
  totalAmount: number;
  currency: string;
  myShareId: string;
  myShareAmount: number;
  myShareStatus: ShareStatus;
  /** Split status (OPEN ...), not the share status. */
  status: SplitStatus;
  deadlineAt: string;
}

export interface ConsentRequest { shareId: string; expiresAt: string }
export interface ShareIntent { intentId: string; amount: number; currency: string; checkoutMode?: 'TEST_BUTTONS' | 'HOSTED_PAGE' }

/** Shown instead of the split button: a DUFFEL hold cannot wait for the split deadline (SplitService). */
export const SPLIT_DUFFEL_TEXT = 'Havayolu bu uçuşun fiyatını kısa süre tuttuğu için hesap bölüştürülemez.';

/** The text when an item of the order is a DUFFEL flight, else null. */
export function splitBlockedText(items: { vertical?: string; flight?: { supplier?: string | null } | null }[] | null | undefined): string | null {
  return items?.some(i => i.vertical === 'FLIGHT' && i.flight?.supplier === 'DUFFEL') ? SPLIT_DUFFEL_TEXT : null;
}

export const SPLIT_DEADLINE_NOTE = 'Herkesin payını son ödeme saatine kadar ödemesi gerekir: en fazla 24 saat, yolculuk yakınsa daha kısa. Ödemeyen olursa sipariş iptal edilir ve yapılan ödemeler iade edilir.';
export const MAX_SPLIT_PARTICIPANTS = 9;

const SHARE_STATUS_TR: Record<string, string> = {
  INVITED: 'Davet edildi',
  ACCEPTED: 'Kabul etti, ödeme bekleniyor',
  DECLINED: 'Reddetti',
  PAID: 'Ödendi',
  REFUNDED: 'İade edildi',
};

const SPLIT_STATUS_TR: Record<string, string> = {
  OPEN: 'Ödemeler sürüyor',
  COMPLETED: 'Herkes ödedi',
  EXPIRED: 'Süre doldu, iade edildi',
  CANCELLED: 'İptal edildi',
};

export function shareStatusLabel(status: string): string {
  return SHARE_STATUS_TR[status] ?? status;
}

export function splitStatusLabel(status: string): string {
  return SPLIT_STATUS_TR[status] ?? status;
}

/**
 * Equal shares of a total, same rule as the backend: amounts rounded down to the kurus, the remainder goes to the
 * owner. Index 0 is the owner, then one entry per participant. Works in integer kurus to avoid float drift.
 */
export function equalShares(total: number, participantCount: number): number[] {
  const count = participantCount + 1;
  const kurus = Math.round(total * 100);
  if (!Number.isFinite(kurus) || kurus < 0 || participantCount < 1) return [];
  const each = Math.floor(kurus / count);
  const remainder = kurus - each * count;
  return Array.from({ length: count }, (_, i) => (i === 0 ? each + remainder : each) / 100);
}

/** D145: at most this many people in a split, owner included (sum of all parts). */
export const MAX_SPLIT_PEOPLE = 10;

/**
 * D145 shares by number of people, same rule as the backend: every friend total x parts / sum of parts rounded down to
 * the kuruş, the owner (index 0) the rest. All parts 1 gives {@link equalShares}. Empty when the parts are not valid.
 */
export function weightedShares(total: number, parts: number[]): number[] {
  const kurus = Math.round(total * 100);
  const sum = parts.reduce((a, b) => a + b, 0);
  if (!Number.isFinite(kurus) || kurus < 0 || parts.length < 2 || sum > MAX_SPLIT_PEOPLE || parts.some(p => !Number.isInteger(p) || p < 1 || p > 9)) return [];
  const others = parts.slice(1).map(p => Math.floor((kurus * p) / sum));
  return [kurus - others.reduce((a, b) => a + b, 0), ...others].map(k => k / 100);
}

/** "3 sa 12 dk kaldi" / "12 dk kaldi" / "Süre doldu". */
export function deadlineCountdown(deadlineIso: string, nowMs: number, t: (text: string, values?: Readonly<Record<string, string | number>>) => string = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s)): string {
  const ms = new Date(deadlineIso).getTime() - nowMs;
  if (!Number.isFinite(ms)) return '';
  if (ms <= 0) return t('Süre doldu');
  const totalMin = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? t('{h} sa {m} dk kaldı', { h, m }) : t('{m} dk kaldı', { m });
}

const SPLIT_ERRORS_TR: Record<string, string> = {
  SPLIT_NOT_FRIENDS: 'Seçilen kişilerin hepsi arkadaşınız olmalı.',
  SPLIT_TOO_LATE: 'Hizmet yakında başlıyor, arkadaşlarınızın ödemesi için yeterli süre kalmadı. Bu siparişi bölüşmeden ödeyin.',
  TOO_MANY_OPEN_SPLITS: 'Bölüşerek ödenmeyi bekleyen siparişleriniz sınıra ulaştı. Yeni bir siparişi bölüşmek için önce birinin ödenmesini bekleyin ya da birini iptal edin.',
  SPLIT_HOLD_UNAVAILABLE: 'Bu siparişteki uçuşun fiyatını havayolu 24 saat tutmadığı için hesap bölüştürülemez.',
  CONSENT_CODE_INVALID: 'Kod hatalı ya da süresi dolmuş.',
  SPLIT_EXISTS: 'Bu sipariş zaten bölüşülüyor.',
  SPLIT_NOT_OPEN: 'Bölüşme artık açık değil.',
  SHARE_STATE_INVALID: 'Bu pay için bu işlem şu an yapılamaz.',
  SHARE_ALREADY_PAID: 'Bu pay zaten ödendi.',
  SPLIT_PARTICIPANTS_INVALID: 'Katılımcı seçimi geçersiz: 1 ile 9 arkadaş seçin.',
  ORDER_NOT_SPLITTABLE: 'Bu sipariş bölüşülemez. Ödemesi başlamamış bir sipariş olmalı.',
  CONSENT_CODE_REQUIRED: 'Başkasının payını ödemek için onay kodu gerekir.',
  CONSENT_NOT_NEEDED: 'Kendi payınız için onay kodu gerekmez.',
  FRIENDS_UNAVAILABLE: 'Arkadaş listesi şu an kontrol edilemiyor, biraz sonra tekrar deneyin.',
  FRIEND_REQUEST_LIMIT: 'Bugün çok fazla arkadaşlık isteği gönderdiniz. Yarın tekrar deneyin.',
  CONSENT_REQUEST_LIMIT: 'Çok fazla onay kodu istendi. Bir saat sonra tekrar deneyin.',
  ORDER_IS_SPLIT: 'Bu sipariş bölüştürüldü, herkes kendi payını öder.',
  SPLIT_NOT_AVAILABLE: 'Bu siparişte bölüşerek ödeme şu an kullanılamıyor.',
};

/** ORDER_NOT_SPLITTABLE reasons (UX-FIXES-CONTRACT 6). */
export const SPLIT_REASON_TR: Record<string, string> = {
  HOLD_EXPIRED: 'Bu siparişin ayırma süresi doldu. Sepetten yeniden sipariş oluşturun.',
  NOT_AWAITING_PAYMENT: 'Ödenmiş ya da iptal edilmiş sipariş bölüşülemez.',
  PAYMENT_STARTED: 'Ödemesi başlamış sipariş bölüşülemez.',
  WINDOW_PASSED: 'Bölüşme süresi geçti.',
};

export function splitReasonText(reason: unknown): string | null {
  return typeof reason === 'string' ? SPLIT_REASON_TR[reason] ?? null : null;
}


type FillT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fillT: FillT = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** "Ödeme için 12 dk" while the order can still be paid, null once the time is up or the order is not payable. */
export function payTimeLeft(status: string, holdExpiresAt: string | null | undefined, nowMs: number, t: FillT = fillT): string | null {
  if (status !== 'PENDING' || !holdExpiresAt) return null;
  const at = Date.parse(holdExpiresAt);
  if (Number.isNaN(at) || at <= nowMs) return null;
  const min = Math.max(1, Math.ceil((at - nowMs) / 60000));
  const h = Math.floor(min / 60);
  return h > 0 ? t('Ödeme için {h} sa {min} dk', { h, min: min % 60 }) : t('Ödeme için {min} dk', { min });
}

/** Reason text when an unpaid order's time ran out (splitting is then hidden), else null. */
export function expiredSplitReason(status: string, holdExpiresAt: string | null | undefined, nowMs: number): string | null {
  if (status === 'EXPIRED') return SPLIT_REASON_TR.HOLD_EXPIRED;
  if (status !== 'PENDING' || !holdExpiresAt) return null;
  const t = Date.parse(holdExpiresAt);
  return !Number.isNaN(t) && t <= nowMs ? SPLIT_REASON_TR.HOLD_EXPIRED : null;
}

/** Clear Turkish text for a backend error code; falls back to the backend message. */
export function splitErrorText(e: { status?: number; code?: string | null; message?: string; body?: Record<string, unknown> | null }, fallback = 'İşlem başarısız.'): string {
  if (e.code === 'ORDER_NOT_SPLITTABLE') {
    const details = e.body?.details as { reason?: unknown } | null | undefined;
    const reason = splitReasonText(details?.reason);
    if (reason) return reason;
  }
  if (e.code && SPLIT_ERRORS_TR[e.code]) return SPLIT_ERRORS_TR[e.code];
  return e.message || fallback;
}

export function isValidConsentCode(code: string): boolean {
  return /^\d{6}$/.test(code.trim());
}

/** Splitting is offered only to the owner of a payable order that is not split yet. */
export function canOfferSplit(order: { status: string; shared?: boolean | null; split?: unknown; holdExpiresAt?: string | null }, isOwner: boolean, nowMs: number = Date.now()): boolean {
  return isOwner && order.status === 'PENDING' && !order.shared && !order.split
    && !expiredSplitReason(order.status, order.holdExpiresAt, nowMs);
}

const enc = encodeURIComponent;
const base = (orderId: string) => `/api/orders/${enc(orderId)}/split`;

export const splitApi = {
  create: (orderId: string, participantIds: string[], ownerParts = 1, parts: Record<string, number> = {}) => api.post<SplitView>(base(orderId),
    ownerParts === 1 && Object.values(parts).every(p => p === 1) ? { participantIds } : { participantIds, ownerParts, parts }),
  get: (orderId: string) => api.get<SplitView>(base(orderId)),
  invitations: () => api.get<SplitInvitation[]>('/api/split-invitations'),
  accept: (orderId: string, shareId: string) => api.post<unknown>(`${base(orderId)}/shares/${enc(shareId)}/accept`, {}),
  decline: (orderId: string, shareId: string) => api.post<unknown>(`${base(orderId)}/shares/${enc(shareId)}/decline`, {}),
  reassign: (orderId: string, shareId: string, participantId: string) =>
    api.post<unknown>(`${base(orderId)}/shares/${enc(shareId)}/reassign`, { participantId }),
  cancel: (orderId: string) => api.post<unknown>(`${base(orderId)}/cancel`, {}),
  requestConsent: (orderId: string, shareId: string) => api.post<ConsentRequest>(`${base(orderId)}/shares/${enc(shareId)}/consent-requests`, {}),
  shareIntent: (orderId: string, shareId: string, consentCode?: string) =>
    api.post<ShareIntent>(`${base(orderId)}/shares/${enc(shareId)}/payment-intent`, consentCode ? { consentCode: consentCode.trim() } : {}),
  confirm: (intentId: string) => api.post<{ id: string; status: string }>(`/api/payments/intents/${enc(intentId)}/confirm`, { paymentToken: 'TEST_OK' }),
};

/** The split view is fetched only for orders the backend flags as split (a missing flag means not split). */
export const orderIsSplit = (order: { split?: boolean | null }): boolean => order.split === true;
/**
 * Cancelling an open split refunds every paid share in full (SplitService.cancel), to whoever paid it. One row per paid
 * (before) or refunded (after) share, the payer's name first; the same rows on web and app (mobile features/split/rules.ts).
 */
export function splitRefundRows(shares: { displayName: string; paidByDisplayName: string | null; amount: number; currency: string; status: ShareStatus }[]) {
  return shares.filter(s => s.status === 'PAID' || s.status === 'REFUNDED')
    .map(s => ({ name: s.paidByDisplayName ?? s.displayName, amount: s.amount, currency: s.currency }));
}
export const SPLIT_CANCEL_REFUND_HEAD = 'Ödenen paylar tam iade edilir:';
export const SPLIT_CANCEL_NONE_PAID = 'Henüz ödenen pay yok, kimseden para çekilmedi.';

/**
 * i1 (01.01.2027): after his own payment a payer read only "Ödeme bekleniyor". What the code does: the places stay held
 * until the split deadline; when every share is paid the order is confirmed; when the deadline passes first the split
 * expires, the order is cancelled and every paid share is refunded in full (SPLIT-BILL-CONTRACT 2, deadline).
 */
export function paidShareWaitText(deadlineAt: string, amount: string, t: (text: string, values?: Readonly<Record<string, string | number>>) => string, locale = 'tr-TR'): string {
  const until = new Date(deadlineAt).toLocaleString(locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
  return t('Payınız ödendi. Yerler {until} saatine kadar tutuluyor. Herkes öderse sipariş onaylanır. O saate kadar ödemeyen olursa sipariş iptal edilir ve ödediğiniz {amount} tutarın tamamı size iade edilir.', { until, amount });
}

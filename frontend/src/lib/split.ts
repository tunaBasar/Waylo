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
export interface ShareIntent { intentId: string; amount: number; currency: string }

export const SPLIT_DEADLINE_NOTE = 'Herkesin 24 saat icinde payini odemesi gerekir. Odemeyen olursa siparis iptal edilir ve yapilan odemeler iade edilir.';
export const MAX_SPLIT_PARTICIPANTS = 9;

const SHARE_STATUS_TR: Record<string, string> = {
  INVITED: 'Davet edildi',
  ACCEPTED: 'Kabul etti, odeme bekleniyor',
  DECLINED: 'Reddetti',
  PAID: 'Odendi',
  REFUNDED: 'Iade edildi',
};

const SPLIT_STATUS_TR: Record<string, string> = {
  OPEN: 'Odemeler suruyor',
  COMPLETED: 'Herkes odedi',
  EXPIRED: 'Sure doldu, iade edildi',
  CANCELLED: 'Iptal edildi',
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

/** "3 sa 12 dk kaldi" / "12 dk kaldi" / "Sure doldu". */
export function deadlineCountdown(deadlineIso: string, nowMs: number): string {
  const ms = new Date(deadlineIso).getTime() - nowMs;
  if (!Number.isFinite(ms)) return '';
  if (ms <= 0) return 'Sure doldu';
  const totalMin = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} sa ${m} dk kaldi` : `${m} dk kaldi`;
}

const SPLIT_ERRORS_TR: Record<string, string> = {
  SPLIT_NOT_FRIENDS: 'Secilen kisilerin hepsi arkadasin olmali.',
  SPLIT_HOLD_UNAVAILABLE: 'Siparisin suresi uzatilamadi, hesap bolusulemiyor.',
  CONSENT_CODE_INVALID: 'Kod hatali ya da suresi dolmus.',
  SPLIT_EXISTS: 'Bu siparis zaten bolusuluyor.',
  SPLIT_NOT_OPEN: 'Bolusme artik acik degil.',
  SHARE_STATE_INVALID: 'Bu pay icin bu islem su an yapilamaz.',
  SHARE_ALREADY_PAID: 'Bu pay zaten odendi.',
  SPLIT_PARTICIPANTS_INVALID: 'Katilimci secimi gecersiz: 1 ile 9 arkadas sec.',
  ORDER_NOT_SPLITTABLE: 'Bu siparis bolusulemez. Odemesi baslamamis bir siparis olmali.',
  CONSENT_CODE_REQUIRED: 'Baskasinin payini odemek icin onay kodu gerekir.',
  CONSENT_NOT_NEEDED: 'Kendi payin icin onay kodu gerekmez.',
  FRIENDS_UNAVAILABLE: 'Arkadas listesi su an kontrol edilemiyor, biraz sonra tekrar dene.',
  FRIEND_REQUEST_LIMIT: 'Bugun cok fazla arkadaslik istegi gonderdiniz. Yarin tekrar deneyin.',
  CONSENT_REQUEST_LIMIT: 'Cok fazla onay kodu istendi. Bir saat sonra tekrar deneyin.',
  ORDER_IS_SPLIT: 'Bu siparis bolusturuldu, herkes kendi payini oder.',
};

/** Clear Turkish text for a backend error code; falls back to the backend message. */
export function splitErrorText(e: { status?: number; code?: string | null; message?: string }, fallback = 'Islem basarisiz.'): string {
  if (e.code && SPLIT_ERRORS_TR[e.code]) return SPLIT_ERRORS_TR[e.code];
  return e.message || fallback;
}

export function isValidConsentCode(code: string): boolean {
  return /^\d{6}$/.test(code.trim());
}

/** Splitting is offered only to the owner of a payable order that is not split yet. */
export function canOfferSplit(order: { status: string; shared?: boolean | null; split?: unknown }, isOwner: boolean): boolean {
  return isOwner && order.status === 'PENDING' && !order.shared && !order.split;
}

const enc = encodeURIComponent;
const base = (orderId: string) => `/api/orders/${enc(orderId)}/split`;

export const splitApi = {
  create: (orderId: string, participantIds: string[]) => api.post<SplitView>(base(orderId), { participantIds }),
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

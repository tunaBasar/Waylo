import type { ShareStatus, SplitStatus, SplitView } from '@/api';

/** Same rule as the backend: equal shares rounded down to the kuruş, the remainder goes to the owner. */
export function sharePreview(totalAmount: number, participantCount: number): { owner: number; each: number; people: number } | null {
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) return null;
  if (!Number.isInteger(participantCount) || participantCount < 1 || participantCount > 9) return null;
  const people = participantCount + 1;
  const cents = Math.round(totalAmount * 100);
  const eachCents = Math.floor(cents / people);
  const ownerCents = cents - eachCents * participantCount;
  return { owner: ownerCents / 100, each: eachCents / 100, people };
}

/** D145: at most this many people in a split, owner included (sum of all parts). */
export const MAX_SPLIT_PEOPLE = 10;

/**
 * D145, same rule as the backend: every friend total x parts / sum of parts rounded down to the kuruş, the owner (index 0)
 * the rest. All parts 1 is the equal split. Null when the parts are not valid (1-9 each, sum at most 10).
 */
export function weightedShares(totalAmount: number, parts: number[]): number[] | null {
  const cents = Math.round(totalAmount * 100);
  const sum = parts.reduce((a, b) => a + b, 0);
  if (!Number.isFinite(cents) || cents <= 0 || parts.length < 2 || sum > MAX_SPLIT_PEOPLE || parts.some((p) => !Number.isInteger(p) || p < 1 || p > 9)) return null;
  const others = parts.slice(1).map((p) => Math.floor((cents * p) / sum));
  return [cents - others.reduce((a, b) => a + b, 0), ...others].map((c) => c / 100);
}

/** PERSONA-FIXES 8.7: what happens to an open split, shown to everyone in it. */
export const SPLIT_OUTCOME_TEXT = 'Herkesin payını son ödeme saatine kadar ödemesi gerekir: en fazla 24 saat, yolculuk yakınsa daha kısa. Ödemeyen olursa sipariş iptal edilir ve yapılan ödemeler iade edilir.';
/** Shown instead of the split button: a DUFFEL hold cannot wait for the split deadline (SplitService). */
export const SPLIT_DUFFEL_TEXT = 'Havayolu bu uçuşun fiyatını kısa süre tuttuğu için hesap bölüştürülemez.';

/** The text when an item of the order is a DUFFEL flight, else null. */
export function splitBlockedText(items: { vertical?: string; flight?: { supplier?: string | null } | null }[] | null | undefined): string | null {
  return items?.some((i) => i.vertical === 'FLIGHT' && i.flight?.supplier === 'DUFFEL') ? SPLIT_DUFFEL_TEXT : null;
}

/** Line under "Başkasının payını öde" (8.7). */
export const PAY_OTHER_SHARE_TEXT = 'Arkadaşınıza giden onay koduyla onun payını siz ödersiniz.';

/** Remaining time as "23 sa 59 dk" / "12 dk" / "45 sn". Null when expired or invalid. */
export function deadlineText(until: string | null | undefined, now: number, t: FillT = fillT): string | null {
  if (!until) return null;
  const at = Date.parse(until);
  if (Number.isNaN(at) || at <= now) return null;
  const sec = Math.ceil((at - now) / 1000);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return t('{h} sa {m} dk', { h, m });
  if (m > 0) return t('{m} dk {s} sn', { m, s: sec % 60 });
  return t('{s} sn', { s: sec });
}

export const SHARE_STATUS_TR: Record<ShareStatus, string> = {
  INVITED: 'Davet edildi', ACCEPTED: 'Kabul etti', DECLINED: 'Reddetti', PAID: 'Ödendi', REFUNDED: 'İade edildi',
};
export const SPLIT_STATUS_TR: Record<SplitStatus, string> = {
  OPEN: 'Ödemeler bekleniyor', COMPLETED: 'Herkes ödedi', EXPIRED: 'Süre doldu, sipariş iptal edildi', CANCELLED: 'Bölüşme iptal edildi',
};
export const shareStatusText = (s: string) => SHARE_STATUS_TR[s as ShareStatus] ?? s;
export const splitStatusText = (s: string) => SPLIT_STATUS_TR[s as SplitStatus] ?? s;
export const shareTone = (s: string): 'success' | 'warning' | 'error' | 'neutral' =>
  s === 'PAID' ? 'success' : s === 'DECLINED' ? 'error' : s === 'INVITED' || s === 'ACCEPTED' ? 'warning' : 'neutral';

export const CONSENT_CODE_RE = /^\d{6}$/;
export const isConsentCode = (c: string) => CONSENT_CODE_RE.test(c.trim());

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isEmail = (e: string) => EMAIL_RE.test(e.trim());

/** Neutral confirmation: identical whether or not the e-mail belongs to an account. */
export const FRIEND_REQUEST_SENT = 'İstek gönderildi. Bu e-posta ile bir hesap varsa kişiye bildirim iletildi.';

const SPLIT_ERRORS: Record<string, string> = {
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
export function payTimeLeft(status: string, holdExpiresAt: string | null | undefined, now: number, t: FillT = fillT): string | null {
  if (status !== 'PENDING' || !holdExpiresAt) return null;
  const at = Date.parse(holdExpiresAt);
  if (Number.isNaN(at) || at <= now) return null;
  const min = Math.max(1, Math.ceil((at - now) / 60000));
  const h = Math.floor(min / 60);
  return h > 0 ? t('Ödeme için {h} sa {min} dk', { h, min: min % 60 }) : t('Ödeme için {min} dk', { min });
}

/** Reason text when an unpaid order's time ran out (so splitting is hidden), else null. */
export function expiredSplitReason(status: string, holdExpiresAt: string | null | undefined, now: number): string | null {
  if (status === 'EXPIRED') return SPLIT_REASON_TR.HOLD_EXPIRED;
  if (status !== 'PENDING' || !holdExpiresAt) return null;
  const t = Date.parse(holdExpiresAt);
  return !Number.isNaN(t) && t <= now ? SPLIT_REASON_TR.HOLD_EXPIRED : null;
}

export function splitErrorMessage(e: { status?: number; code?: string | null; message?: string; details?: Record<string, unknown> | null }): string {
  if (e.code === 'ORDER_NOT_SPLITTABLE') {
    const reason = splitReasonText(e.details?.reason);
    if (reason) return reason;
  }
  if (e.code && SPLIT_ERRORS[e.code]) return SPLIT_ERRORS[e.code];
  if (e.status === 0) return 'Sunucuya bağlanılamıyor.';
  return e.message || 'İşlem başarısız.';
}

/** Shares the owner may reassign. */
export const declinedShares = (v: SplitView) => v.shares.filter((s) => s.status === 'DECLINED');

/**
 * Cancelling an open split refunds every paid share in full (SplitService.cancel), to whoever paid it. One row per paid
 * (before) or refunded (after) share, the payer's name first; twin of web lib/split.ts splitRefundRows.
 */
export function splitRefundRows(shares: { displayName: string; paidByDisplayName: string | null; amount: number; currency: string; status: string }[]) {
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

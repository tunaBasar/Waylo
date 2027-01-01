/** Voucher QR payload helpers. Import-free on purpose so it can be unit tested with node --test. */

/** i7-6: one date form per language, inline so node tests load this file without imports (same rule as lib/short-date). */
const dateSep = (): string => (typeof document !== 'undefined' && document.documentElement.lang === 'en' ? '/' : '.');
export const VOUCHER_PREFIX = 'WAYLO1';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_RE = /^[A-Za-z0-9_-]{22}$/;

export interface ParsedVoucherPayload {
  voucherId: string;
  code: string;
}

/** Parses `WAYLO1:<voucherId>:<code>`. Returns null for anything else (surrounding whitespace is ignored). */
export function parseVoucherPayload(raw: string | null | undefined): ParsedVoucherPayload | null {
  if (typeof raw !== 'string') return null;
  const parts = raw.trim().split(':');
  if (parts.length !== 3 || parts[0] !== VOUCHER_PREFIX) return null;
  if (!UUID_RE.test(parts[1]) || !CODE_RE.test(parts[2])) return null;
  return { voucherId: parts[1].toLowerCase(), code: parts[2] };
}

const REDEEM_ERRORS: Record<string, string> = {
  INVALID_VOUCHER: 'Bu kodla rezervasyon bulunamadı, kodu kontrol edin.',
  WRONG_SUPPLIER: 'Bu rezervasyon bu işletmeye ait değil.',
  NOT_YET_VALID: 'Bu rezervasyonun kodu henüz geçerli değil.',
  EXPIRED: 'Bu rezervasyonun kodunun süresi dolmuş.',
  VOID: 'Bu rezervasyon iptal edilmiş.',
  ALREADY_REDEEMED: 'Bu kod daha önce kullanılmış.',
  TOO_MANY_ATTEMPTS: 'Çok fazla başarısız deneme. Bir dakika sonra tekrar deneyin.',
  FORBIDDEN: 'Bu işletme için kod okutma yetkiniz yok.',
  // i6: the same first sentence the customer sees in place of the QR code (licence-wait LICENCE_NOT_APPROVED_SCAN_TEXT)
  DRIVER_LICENCE_NOT_APPROVED: 'Ehliyet henüz onaylanmadı. Araç teslim edilemez.',
  PAYMENT_SERVICE_UNAVAILABLE: 'Ödeme servisi şu an kullanılamıyor, kod kullanılmadı. Tekrar deneyin.',
  // SHORT-CODE-CONTRACT 2
  AMBIGUOUS_CODE: 'Bu kısa kod birden fazla rezervasyona uyuyor, QR kodu okutun.',
  SHORT_CODE_UNAVAILABLE: 'Kısa kod şu an kullanılamıyor, QR kodu okutun.',
};

/** "2026-11-27T21:00:00Z" -> "28.11.2026 00:00" (Europe/Istanbul, fixed UTC+3). */
export function fmtIstanbul(iso: string): string | null {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  const d = new Date(t + 3 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  const sep = dateSep();
  return `${p(d.getUTCDate())}${sep}${p(d.getUTCMonth() + 1)}${sep}${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** z1/z2 second round: a wrong code names what the desk looks for (no "kupon" on any scan page). */
const NOT_FOUND: Record<string, string> = {
  BUS: 'Bu kodla bilet bulunamadı, kodu kontrol edin.',
  CAR: 'Bu kodla rezervasyon bulunamadı, kodu kontrol edin.',
  HOTEL: 'Bu kodla rezervasyon bulunamadı, kodu kontrol edin.',
  TOUR: 'Bu kodla bilet bulunamadı, kodu kontrol edin.',
  CAR_RENTAL: 'Bu kodla rezervasyon bulunamadı, kodu kontrol edin.',
  TRAVEL_AGENCY: 'Bu kodla bilet bulunamadı, kodu kontrol edin.',
};

export function redeemErrorMessage(code: string | null | undefined, fallback = 'Kod okutulamadı.', body?: { validFrom?: unknown } | null, kind?: string | null): string {
  if (code === 'INVALID_VOUCHER' && kind && NOT_FOUND[kind]) return NOT_FOUND[kind];
  if (code === 'NOT_YET_VALID' && typeof body?.validFrom === 'string') {
    const when = fmtIstanbul(body.validFrom);
    if (when) return `Bu kod ${when} itibarıyla geçerli olur.`;
  }
  return (code && REDEEM_ERRORS[code]) || fallback;
}
/**
 * D136 "Ay sonu" (docs/contracts/MONTH-END-CONTRACT.md): the admin statement per company and month, one company by item,
 * and who waits for money. Pure helpers, no imports (node tests load this file as is). Read side only.
 */

export interface MonthEndRow {
  organizationId: string; currency: string; legalTitle: string | null; taxIdMissing: boolean;
  opening: number; sales: number; commission: number; withholding: number; released: number; ledgerDebits: number;
  adjustments: number; reservedForPayout: number; paidOut: number; closing: number; toPay: number; debt: number;
  itemCount: number;
  /** running month: what the company sees on "Kazançlar" (payable + in holdback); null for a closed month */
  partnerBalance: number | null;
  /** running month: closing equals partnerBalance; null for a closed month */
  balanced: boolean | null;
}
export interface MonthEndTotal { currency: string; opening: number; released: number; closing: number; ledger: number; matchesLedger: boolean }
export interface MonthEndStatement { month: string; monthOpen: boolean; from: string; to: string; rows: MonthEndRow[]; totals: MonthEndTotal[] }
export interface MonthEndItem {
  orderId: string; orderItemId: string; vertical: string; currency: string; releasedAt: string;
  sales: number; commission: number; withholding: number; net: number; status: string;
}
export interface MonthEndPayoutLine { at: string; type: string; currency: string; delta: number; reference: string | null }
export interface MonthEndDetail { month: string; organizationId: string; items: MonthEndItem[]; payoutLedger: MonthEndPayoutLine[] }
export interface WaitingCompany {
  organizationId: string; currency: string; legalTitle: string | null; releasedOpen: number; since: string | null;
  businessDaysGone: number; late: boolean; bankAccountStatus: string | null; payoutProfileStatus: string | null; openRequestStatus: string | null;
}

export const PROMISED_BUSINESS_DAYS = 7;
export const monthEndPath = (month: string) => `/api/admin/month-end?month=${encodeURIComponent(month)}`;
export const monthEndCsvPath = (month: string) => `/api/admin/month-end.csv?month=${encodeURIComponent(month)}`;
export const monthEndCsvName = (month: string) => `ay-sonu-${month}.csv`;
export const monthEndDetailPath = (month: string, org: string) =>
  `/api/admin/month-end/detail?month=${encodeURIComponent(month)}&organizationId=${encodeURIComponent(org)}`;
export const WAITING_PATH = '/api/admin/month-end/waiting';

export const MONTH_OPEN_TEXT = 'Ay henüz kapanmadı: tutarlar ay sonuna kadar değişebilir.';
export const TAX_MISSING_TEXT = 'Unvan veya vergi numarası eksik: vergi dairesine beyan edilemez.';
export const LEDGER_OK_TEXT = 'Firmaların toplamı hesap defteriyle kuruşu kuruşuna tutuyor.';
export const LEDGER_MISMATCH_TEXT = 'Firmaların toplamı hesap defteriyle tutmuyor: mutabakatı kontrol edin.';
export const NOTHING_AUTOMATIC_TEXT = 'Hiçbir ödeme otomatik yapılmaz; ödeme, firmanın talebi ve yönetici onayıyla çıkar.';

/** The statement rule in one sentence, for the page and the print. */
export const STATEMENT_RULE_TEXT = 'Kapanış = açılış + serbest kalan hakediş − hesaptan düşülen + düzeltme − ödemeye ayrılan.';

/** Opening plus the month's movements, to the kuruş (the screen checks what the server says). */
export function closingOf(r: Pick<MonthEndRow, 'opening' | 'released' | 'ledgerDebits' | 'adjustments' | 'reservedForPayout'>): number {
  const k = (v: number) => Math.round(v * 100);
  return (k(r.opening) + k(r.released) - k(r.ledgerDebits) + k(r.adjustments) - k(r.reservedForPayout)) / 100;
}

export const rowAddsUp = (r: MonthEndRow): boolean => Math.round(closingOf(r) * 100) === Math.round(r.closing * 100);

/** "1.234,56 TL" (Turkish grouping), with the sign. */
export function tl(value: number | null | undefined, currency = 'TRY'): string {
  const n = Number(value ?? 0);
  const [int, frac] = Math.abs(n).toFixed(2).split('.');
  return `${n < 0 ? '-' : ''}${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${frac} ${currency === 'TRY' ? 'TL' : currency}`;
}

const BANK: Record<string, string> = { VERIFIED: 'Onaylı', PENDING_VERIFICATION: 'Onay bekliyor', REJECTED: 'Reddedildi', DISABLED: 'Kapalı' };
const PROFILE: Record<string, string> = { ACTIVE: 'Onaylı', SUBMITTED: 'Onay bekliyor', DRAFT: 'Taslak', REJECTED: 'Reddedildi', SYNC_FAILED: 'Aktarılamadı' };
const REQUEST: Record<string, string> = { REQUESTED: 'Talep edildi', APPROVED: 'Onaylandı', PROCESSING: 'İşleniyor' };

export const bankText = (s: string | null | undefined) => (s ? BANK[s] ?? s : 'Banka hesabı yok');
export const profileText = (s: string | null | undefined) => (s ? PROFILE[s] ?? s : 'Ödeme bilgisi yok');
export const requestText = (s: string | null | undefined) => (s ? REQUEST[s] ?? s : 'Talep yok');

/** "5 / 7 iş günü" or "9 / 7 iş günü, gecikti". */
export function daysText(w: Pick<WaitingCompany, 'businessDaysGone' | 'late'>): string {
  return `${w.businessDaysGone} / ${PROMISED_BUSINESS_DAYS} iş günü${w.late ? ', gecikti' : ''}`;
}

/** What still keeps a waiting company from being paid (none = can be paid once it asks or an admin acts). */
export function waitingBlockers(w: Pick<WaitingCompany, 'bankAccountStatus' | 'payoutProfileStatus' | 'openRequestStatus'>): string[] {
  const out: string[] = [];
  if (w.bankAccountStatus !== 'VERIFIED') out.push(`Banka hesabı: ${bankText(w.bankAccountStatus)}`);
  if (w.payoutProfileStatus !== 'ACTIVE') out.push(`Ödeme bilgileri: ${profileText(w.payoutProfileStatus)}`);
  if (!w.openRequestStatus) out.push('Firma ödeme talep etmedi');
  return out;
}

const PAYOUT_TYPE: Record<string, string> = {
  RESERVE: 'Ödeme talebine ayrıldı', RESERVE_RELEASE: 'Ödeme talebi geri bırakıldı', ADJUSTMENT_DEBIT: 'Borç (düzeltme)', ADJUSTMENT_CREDIT: 'Alacak (düzeltme)', PAID: 'Ödendi',
};
export const payoutTypeText = (t: string) => PAYOUT_TYPE[t] ?? t;

/** "dd.MM.yyyy HH:mm" in Istanbul. */
export function istanbulDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 3 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** "yyyy-MM-dd" to "dd.MM.yyyy". */
export const dayText = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');

/** Running month, red row: "Dökümde 900,00 TL, firmanın Kazançlar ekranında 0,00 TL." Null when it matches or was not checked. */
export function partnerMismatchText(r: Pick<MonthEndRow, 'balanced' | 'closing' | 'partnerBalance' | 'currency'>): string | null {
  if (r.balanced !== false) return null;
  return `Tutmuyor: dökümde ${tl(r.closing, r.currency)}, firmanın Kazançlar ekranında ${tl(r.partnerBalance, r.currency)}.`;
}

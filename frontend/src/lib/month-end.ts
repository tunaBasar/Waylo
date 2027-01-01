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
  /** D136: cancelled into an open ticket this month, not in sales */
  cancelledSales: number;
  /** D136: ticketed flights, money Waylo pays the airline, not in sales and never payable */
  airlineSettled: number;
  /** D136: discount Waylo paid on the company's sales (in sales) */
  wayloDiscount: number;
  /** D136: part of ledgerDebits the payment provider transferred to the company itself */
  providerTransferred: number;
  /** D136: sales - commission - withholding = released */
  salesAddUp: boolean;
}
export interface MonthEndTotal {
  currency: string; opening: number; released: number; closing: number; ledger: number; matchesLedger: boolean;
  /** D145 follow-up: customer money of splits not funded yet at the end of the month; never a company's */
  splitPending?: number;
}

/** "Bölüşmede bekleyen müşteri parası: 6.660,00 TL ..." or null when none. */
export function splitPendingText(t: Pick<MonthEndTotal, 'splitPending' | 'currency'>): string | null {
  return t.splitPending && t.splitPending > 0
    ? `Bölüşmede bekleyen müşteri parası: ${tl(t.splitPending, t.currency)}. Bölüşme tamamlanınca emanete geçer, tamamlanmazsa iade edilir; hiçbir firmanın parası değildir.`
    : null;
}
export interface MonthEndStatement { month: string; monthOpen: boolean; from: string; to: string; rows: MonthEndRow[]; totals: MonthEndTotal[] }
export interface MonthEndItem {
  orderId: string; orderItemId: string; vertical: string; currency: string; releasedAt: string;
  sales: number; commission: number; withholding: number; net: number; status: string; settlementReason: string | null;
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
/** D136 4: Okan looked for "Excel"; the file is CSV that Excel opens (';' and decimal comma). */
export const CSV_BUTTON_TEXT = 'Excel dökümü (CSV)';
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

/** D136 4: a table cell without the currency ("1.234,56"); the table says the currency once (1366 px fit). */
export function amountCell(value: number | null | undefined): string {
  return tl(value, 'TRY').replace(/ TL$/, '');
}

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

/**
 * D136 (Okan 01.01.2027): why a row's numbers differ from a plain sale, one sentence each, so "released = deducted, closing 0"
 * or a sale that is not income never needs a guess.
 */
export function rowNotes(r: Pick<MonthEndRow, 'currency' | 'cancelledSales' | 'airlineSettled' | 'wayloDiscount' | 'providerTransferred' | 'ledgerDebits'>
  & Partial<Pick<MonthEndRow, 'sales' | 'reservedForPayout' | 'closing' | 'opening' | 'released'>>): string[] {
  const out: string[] = [];
  // w2 (Okan): why a closing is below zero, instead of a bare "Borç"
  if ((r.closing ?? 0) < 0 && (r.reservedForPayout ?? 0) > 0) {
    out.push(`Eksi kapanış: ödeme talebine ayrılan ${tl(r.reservedForPayout ?? 0, r.currency)}, bu dökümdeki hakedişten (açılış ${tl(r.opening ?? 0, r.currency)} + serbest kalan ${tl(r.released ?? 0, r.currency)}) fazla. Satışı görünmeyen bir talep, satış kayıtları silinmiş bir firmayı (örneğin test verisi) gösterir.`);
  }
  if (r.cancelledSales > 0) out.push(`İptal edilip açık bilete çevrilen satış ${tl(r.cancelledSales, r.currency)}: firmaya ödenmez, satışa dahil değil.`);
  if (r.airlineSettled > 0) out.push(`Biletlenen uçuşlar ${tl(r.airlineSettled, r.currency)}: havayoluna ödenir, firmanın geliri değil, satışa dahil değil.`);
  if (r.wayloDiscount > 0) out.push(`Waylo indirimi ${tl(r.wayloDiscount, r.currency)}: indirimi Waylo karşıladı, firmanın satışına dahil.`);
  if (r.providerTransferred > 0) out.push(`Ödeme kuruluşu (iyzico) ${tl(r.providerTransferred, r.currency)} tutarı firmaya doğrudan aktardı: hesaptan düşüldü, Waylo ayrıca ödemez.`);
  const other = Math.round((r.ledgerDebits - r.providerTransferred) * 100) / 100;
  if (other > 0) out.push(`Serbest kaldıktan sonra iade ${tl(other, r.currency)}: hesaptan düşüldü.`);
  return out;
}

/** D136: sales - commission - withholding = released, to the kuruş (the screen checks what the server says). */
export function salesAddUp(r: Pick<MonthEndRow, 'sales' | 'commission' | 'withholding' | 'released'>): boolean {
  const k = (v: number) => Math.round(v * 100);
  return k(r.sales) - k(r.commission) - k(r.withholding) === k(r.released);
}

const REASON: Record<string, string> = {
  CANCEL_OPEN_TICKET: 'iptal, açık bilete çevrildi: firmaya ödenmez', CANCEL_REFUND: 'iptal, iade edildi: firmaya ödenmez',
  TICKETING: 'biletlendi: havayoluna ödenir', NO_SHOW: 'gelmedi (no-show)', REDEMPTION: 'kullanıldı',
  CANCEL_NO_REFUND: 'iptal, iade yok: firmanın payı kalır',
};
const VERTICAL: Record<string, string> = { HOTEL: 'Otel', CAR: 'Araç', FLIGHT: 'Uçuş', BUS: 'Otobüs', TOUR: 'Tur' };
/** w2: HOTEL, CAR, ... in Turkish (the code itself when unknown). */
export const verticalText = (v: string | null | undefined) => (v ? VERTICAL[v] ?? v : '');
/** A detail line's reason in Turkish ("" when none). */
export const reasonText = (reason: string | null | undefined) => (reason ? REASON[reason] ?? reason : '');

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
/** "2026-12" -> "Aralık 2026" (the browser's month field spoke the browser's language). */
export const monthName = (m: string) => (/^\d{4}-\d{2}$/.test(m) ? `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` : m);
/** The last `count` months up to `latest`, newest first ("YYYY-MM"). */
export function monthChoices(latest: string, count = 24): string[] {
  let y = Number(latest.slice(0, 4)), mo = Number(latest.slice(5, 7));
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(`${y}-${String(mo).padStart(2, '0')}`);
    if (--mo === 0) { mo = 12; y--; }
  }
  return out;
}

/** Longest waiting first (the list says so); equal waits by amount, largest first. */
export function byLongestWait<T extends Pick<WaitingCompany, 'businessDaysGone' | 'releasedOpen'>>(list: T[]): T[] {
  return [...list].sort((a, b) => b.businessDaysGone - a.businessDaysGone || b.releasedOpen - a.releasedOpen);
}
export const WAITING_ORDER_TEXT = 'Sıra: en uzun bekleyen firma en üstte, aynı sürede tutarı büyük olan önce.';

/** D136 4: reads the downloaded statement (BOM, ';', decimal comma) back to numbers per column name. */
export function parseStatementCsv(text: string): { header: string[]; rows: Record<string, string>[] } {
  const lines = text.replace(/^\uFEFF/, '').split('\r\n').filter(l => l.length > 0);
  const header = lines[0].split(';');
  return { header, rows: lines.slice(1).map(l => Object.fromEntries(l.split(';').map((v, i) => [header[i], v]))) };
}
export const csvNumber = (v: string) => Number(v.replace(/\./g, '').replace(',', '.'));

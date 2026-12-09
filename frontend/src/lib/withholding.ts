/** E-ticaret stopajı (IYZICO-CONTRACT 9, 9.1). Pure helpers, no imports, so node tests can load this file. */

export interface WithholdingRow {
  organizationId: string;
  legalTitle: string | null;
  taxIdType: 'VKN' | 'TCKN' | null;
  taxId: string | null;
  itemCount: number;
  base: number | string;
  withheld: number | string;
}

export interface WithholdingReport {
  month: string;
  dueDate: string;
  totalBase: number | string;
  totalWithheld: number | string;
  rows: WithholdingRow[];
}

export const EMPTY_MONTH_TEXT = 'Bu ay için stopaj kaydı yok.';

/** "YYYY-MM" of the month before `now`, in Europe/Istanbul (fixed UTC+3). */
export function defaultReportMonth(now: Date = new Date()): string {
  const t = new Date(now.getTime() + 3 * 3_600_000);
  let y = t.getUTCFullYear();
  let m = t.getUTCMonth(); // 0-based current month = 1-based previous month
  if (m === 0) { y -= 1; m = 12; }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function isValidMonth(month: string | null | undefined): month is string {
  return !!month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

/** "2027-01-26" -> "26.01.2027"; anything else is returned unchanged. */
export function formatDueDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}.${m[2]}.${m[1]}` : (iso ?? '');
}

export function dueNote(dueDate: string | null | undefined): string {
  return `Kesilen stopaj, muhtasar ve prim hizmet beyannamesi ile ${formatDueDate(dueDate)} tarihine kadar beyan edilir.`;
}

/** 1234.5 -> "1.234,50 TL" (tr-TR, built by hand so it does not depend on ICU data). */
export function formatTl(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return '-';
  const [int, frac] = Math.abs(n).toFixed(2).split('.');
  return `${n < 0 ? '-' : ''}${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${frac} TL`;
}

export function csvFileName(month: string): string {
  return `stopaj-${month}.csv`;
}

export function csvPath(month: string): string {
  return `/api/admin/withholding-tax.csv?month=${encodeURIComponent(month)}`;
}

export function reportPath(month: string): string {
  return `/api/admin/withholding-tax?month=${encodeURIComponent(month)}`;
}

/** Partner earnings row: "Stopaj (%1)" as a negative amount, only when something was withheld. */
export function withholdingLine(row: { withholdingTaxAmount?: number | string | null }): { label: string; amount: number } | null {
  const n = Number(row.withholdingTaxAmount ?? 0);
  return Number.isFinite(n) && n > 0 ? { label: 'Stopaj (%1)', amount: -n } : null;
}

/** Admin payout profile review: "Kesilir" or "Muaf (neden)". */
export function withholdingStatusText(status: string | null | undefined, reason?: string | null, documentId?: string | null): string {
  if (status === 'EXEMPT') {
    const base = reason && reason.trim() ? `Muaf (${reason.trim()})` : 'Muaf';
    return documentId ? `${base}, Belge: ${documentId}` : base;
  }
  return 'Kesilir';
}

/** Partner earnings total card: "Stopaj (%1)" only when the summary carries a positive totalWithholdingTax. */
export function withholdingTotalLine(t: { totalWithholdingTax?: number | string | null }): { label: string; amount: number } | null {
  const n = Number(t.totalWithholdingTax ?? 0);
  return Number.isFinite(n) && n > 0 ? { label: 'Stopaj (%1)', amount: -n } : null;
}

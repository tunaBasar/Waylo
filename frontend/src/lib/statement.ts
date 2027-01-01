/**
 * COMPANY-CUSTOMERS-CONTRACT 2 "Döküm al" and 2.2 cost code: pure helpers. Twin of mobile/src/features/orders/statement.ts
 * (same names, same behaviour). The server (package-booking StatementService) computes every row and total.
 */

export type StatementBy = 'PURCHASE' | 'TRAVEL';
export interface StatementRow {
  orderId: string; orderCode: string; purchaseDate: string | null; kinds: string; description: string; travellers: string;
  serviceStart: string | null; serviceEnd: string | null; gross: number; vat: number; serviceFee: number; refunded: number;
  remaining: number; invoiceTitle: string | null; costCode: string | null; share: boolean; kindCodes?: string[];
}

/** The kinds of a row in the page language: from the codes (the server's Turkish "kinds" stays for old answers). */
export const STATEMENT_KIND_LABEL: Record<string, string> = { HOTEL: 'Otel', FLIGHT: 'Uçuş', BUS: 'Otobüs', CAR: 'Araç', TOUR: 'Tur' };
export function statementKinds(r: Pick<StatementRow, 'kinds' | 'kindCodes'>, t: (s: string) => string = s => s): string {
  return r.kindCodes && r.kindCodes.length ? r.kindCodes.map(c => t(STATEMENT_KIND_LABEL[c] ?? c)).join(', ') : r.kinds;
}
export interface StatementTotals { count: number; gross: number; vat: number; serviceFee: number; refunded: number; remaining: number }
export interface Statement { from: string; to: string; by: StatementBy; rows: StatementRow[]; totals: StatementTotals }

export const STATEMENT_TITLE = 'Döküm al';
export const STATEMENT_INTRO = 'Seçtiğiniz tarih aralığındaki ödenmiş siparişlerinizin dökümü. Bölüşülen siparişlerde yalnız sizin ödediğiniz pay yazar. Belge fatura yerine geçmez.';
export const STATEMENT_BY_LABEL: Record<StatementBy, string> = { PURCHASE: 'Satın alma tarihine göre', TRAVEL: 'Seyahat tarihine göre' };
export const COST_CODE_LABEL = 'Masraf ya da proje kodu';
export const COST_CODE_HINT = 'İsteğe bağlı, en fazla 40 karakter. Belgede ve dökümde görünür.';
export const COST_CODE_MAX = 40;

/** yyyy-mm-dd of the first and the last day of the month of `today` (yyyy-mm-dd). */
export function monthRange(today: string): { from: string; to: string } {
  const [y, m] = today.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, '0')}` };
}

/** null when the range is valid, otherwise the server's text. */
export function statementRangeError(from: string, to: string): string | null {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(from) || !iso.test(to) || to < from) return 'Başlangıç ve bitiş tarihini seçin, bitiş başlangıçtan önce olamaz.';
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (days >= 366) return 'Döküm en fazla 366 günü kapsayabilir.';
  return null;
}

/** The cost code as stored (spaces squashed) or the error text. */
export function normalizeCostCode(raw: string): { value: string | null; error: string | null } {
  const v = raw.trim().replace(/\s+/g, ' ');
  if (v.length > COST_CODE_MAX) return { value: null, error: 'Masraf ya da proje kodu en fazla 40 karakter olabilir.' };
  return { value: v === '' ? null : v, error: null };
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/** The line of the booking document ("" without a code). */
export function costCodeDocHtml(code: string | null | undefined, t: (s: string) => string = s => s): string {
  return code ? `<p class="doc-cost-code"><strong>${esc(t(COST_CODE_LABEL))}:</strong> ${esc(code)}</p>` : '';
}

export const statementPaths = {
  json: (from: string, to: string, by: StatementBy) => `/api/orders/me/statement?from=${from}&to=${to}&by=${by}`,
  csv: (from: string, to: string, by: StatementBy) => `/api/orders/me/statement?from=${from}&to=${to}&by=${by}&format=csv`,
  costCode: (orderId: string) => `/api/orders/${encodeURIComponent(orderId)}/cost-code`,
};

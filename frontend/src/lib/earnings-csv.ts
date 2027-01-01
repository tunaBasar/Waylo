/**
 * Earnings CSV for the accountant (feedback s1, item 13): the rows the earnings page shows for the chosen period, one
 * line per sale with gross, commission, withholding and net. Same format as the hotel reports CSV (ReportCsv.java): UTF-8
 * with BOM, semicolon, decimal comma, a leading = + - @ is neutralised so Excel never runs a formula.
 */
export interface EarningsCsvRow {
  orderItemId: string;
  vertical: string;
  gross: number | string;
  commission: number | string;
  partnerNet: number | string;
  withholdingTaxAmount?: number | string | null;
  commissionRate?: number | string | null;
  escrowState: string;
  currency?: string | null;
  heldAt: string | null;
  releasedAt: string | null;
  hotelName?: string | null;
}

export function csvCell(v: string | null | undefined): string {
  let s = v ?? '';
  if (s && '=+-@'.includes(s[0]) && !/^-?\d+(,\d+)?$/.test(s)) s = `'${s}`;
  if (/[;"\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

const dec = (v: number | string | null | undefined): string => {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2).replace('.', ',') : String(v);
};
const day = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 3 * 3_600_000).toISOString().slice(0, 10).split('-').reverse().join('.') : '');

export function earningsCsv(rows: EarningsCsvRow[], fallbackCurrency: string | null, label: (r: EarningsCsvRow) => { vertical: string; state: string }): string {
  // D150: the hotel column only when the server named a hotel (chains), so other companies keep their columns
  const withHotel = rows.some(r => r.hotelName);
  const lines = [['Sipariş kalemi', 'Tür', 'Brüt satış', 'Komisyon oranı (%)', 'Komisyon', 'Stopaj', 'Size kalan (net)', 'Para birimi', 'Durum', 'Ödeme alındı', 'Size aktarıldı', ...(withHotel ? ['Otel'] : [])]];
  for (const r of rows) {
    const l = label(r);
    const rate = r.commissionRate === null || r.commissionRate === undefined || r.commissionRate === '' ? '' : dec(Number(r.commissionRate) * 100);
    lines.push([r.orderItemId, l.vertical, dec(r.gross), rate, dec(r.commission), dec(r.withholdingTaxAmount ?? 0),
      dec(r.partnerNet), r.currency ?? fallbackCurrency ?? '', l.state, day(r.heldAt), day(r.releasedAt), ...(withHotel ? [r.hotelName ?? ''] : [])]);
  }
  return '\uFEFF' + lines.map(c => c.map(csvCell).join(';')).join('\r\n') + '\r\n';
}

export function earningsCsvName(from: string, to: string): string {
  return `waylo-kazanc${from ? `-${from}` : ''}${to ? `_${to}` : ''}.csv`;
}

/**
 * The sum under a sale's net (feedback s2: 2.400,02 sold, 2.140,02 for him, the 260,00 unexplained):
 * "2.400,02 − 240,00 komisyon − 20,00 stopaj = 2.140,02". A rest that none of the known parts explains is named, never hidden.
 */
export function netFormula(r: Pick<EarningsCsvRow, 'gross' | 'commission' | 'partnerNet' | 'withholdingTaxAmount'>, fmt: (n: number) => string): string {
  const gross = Number(r.gross), commission = Number(r.commission), net = Number(r.partnerNet);
  const withholding = Number(r.withholdingTaxAmount ?? 0) || 0;
  const rest = Math.round((gross - commission - withholding - net) * 100) / 100;
  const parts = [fmt(gross), `− ${fmt(commission)} komisyon`];
  if (withholding > 0) parts.push(`− ${fmt(withholding)} stopaj`);
  if (rest !== 0) parts.push(`${rest > 0 ? '−' : '+'} ${fmt(Math.abs(rest))} diğer kesinti`);
  return `${parts.join(' ')} = ${fmt(net)}`;
}

/**
 * Feedback s6 (item 10): 2.000 sold, 200 commission, 1.781,98 shown. The box says both deductions of the shown sales
 * (refunded ones left out): "Tutarlar komisyon (200,00) ve stopaj (18,02) düşülmüş olarak gösterilir."
 */
export function deductionsLine(rows: Pick<EarningsCsvRow, 'commission' | 'withholdingTaxAmount' | 'escrowState'>[], fmt: (n: number) => string): string | null {
  const live = rows.filter(r => r.escrowState !== 'REFUNDED');
  if (live.length === 0) return null;
  const commission = live.reduce((s, r) => s + (Number(r.commission) || 0), 0);
  const withholding = live.reduce((s, r) => s + (Number(r.withholdingTaxAmount ?? 0) || 0), 0);
  return withholding > 0
    ? `Tutarlar komisyon (${fmt(commission)}) ve stopaj (${fmt(withholding)}) düşülmüş olarak gösterilir.`
    : `Tutarlar komisyon (${fmt(commission)}) düşülmüş olarak gösterilir.`;
}

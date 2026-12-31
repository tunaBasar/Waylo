/** PERSONA-FIXES-CONTRACT 10.2 and 10.3: one order's money for Waylo's staff. Pure helpers, the totals come from the server. */

export type Money = number | string;

export interface OrderMoneyPayment {
  intentId: string; payerId: string; split: boolean; provider: string; status: string; amount: Money;
  serviceFeeAmount: Money; refundedAmount: Money; currency: string | null; createdAt: string | null; updatedAt: string | null;
}
export interface OrderMoneyItem {
  orderItemId: string; paymentIntentId: string | null; vertical: string; supplierOrganizationId: string | null; gross: Money | null;
  charged: Money | null; commissionRate: Money | null; commissionAmount: Money | null; withholdingTaxAmount: Money | null;
  supplierAmount: Money | null; escrowStatus: string; settlementReason: string | null; heldAt: string | null;
  releasedAt: string | null; refundedAt: string | null;
}
export interface OrderMoneyTotals {
  collected: Money; refunded: Money; commission: Money; withholding: Money; supplierShare: Money; serviceFee: Money;
  stillHeld: Money; openTicket: Money; supplierSettlement: Money; platformDiscount: Money;
}
export interface OrderMoneyLedgerEntry {
  entryId: string; groupId: string | null; occurredAt: string; orderItemId: string | null; account: string;
  debitAmount: Money; creditAmount: Money; currency: string; correlationId: string | null; description: string | null;
}
export interface OrderMoney {
  orderId: string; currency: string | null; payments: OrderMoneyPayment[]; items: OrderMoneyItem[]; totals: OrderMoneyTotals;
  balanced: boolean; difference: Money; ledger: OrderMoneyLedgerEntry[];
}

/** GET path for a full id or the 8 character code ("#8d6fb3f9" works too). */
export function orderMoneyPath(idOrCode: string): string {
  return `/api/admin/ledger/orders/${encodeURIComponent(idOrCode.trim().replace(/^#/, ''))}`;
}

/** The ?order= value of /admin/payments, or ''. */
export function orderParam(search: string): string {
  return new URLSearchParams(search).get('order')?.trim() ?? '';
}

export const LEDGER_ACCOUNT_LABEL: Record<string, string> = {
  CUSTOMER_PAYMENT: 'Müşteri ödemesi',
  CUSTOMER_FUNDS_HELD: 'Emanetteki müşteri parası',
  PLATFORM_COMMISSION: 'Waylo komisyonu',
  SUPPLIER_PAYABLE: 'İşletme hakedişi',
  SUPPLIER_PAID: 'İşletmeye aktarılan',
  CUSTOMER_REFUND: 'Müşteriye iade',
  PROVIDER_FEE: 'Ödeme kuruluşu ücreti',
  PLATFORM_DISCOUNT_COST: 'Waylo indirim gideri',
  OPEN_TICKET_LIABILITY: 'Açık bilet borcu',
  PLATFORM_SERVICE_FEE: 'Hizmet bedeli',
  OPEN_TICKET_INCOME: 'Açık bilet geliri',
  SUPPLIER_SETTLEMENT: 'Ücretli tedarikçiye borç',
  WITHHOLDING_TAX_PAYABLE: 'Stopaj (vergi dairesine)',
};

export function accountLabel(account: string): string {
  return LEDGER_ACCOUNT_LABEL[account] ?? account;
}

export const ESCROW_LABEL: Record<string, string> = { HELD: 'Emanette', RELEASED: 'Serbest bırakıldı', REFUNDED: 'İade edildi' };

export const SETTLEMENT_LABEL: Record<string, string> = {
  CANCEL_REFUND: 'İptal, iade',
  CANCEL_OPEN_TICKET: 'İptal, açık bilet',
  TICKETING: 'Bilet kesildi (ücretli tedarikçi)',
};

/** Without an admin read of customer names: the short customer code. */
export function payerLabel(payerId: string, names?: Record<string, string>): string {
  return names?.[payerId] ?? `Müşteri #${payerId.slice(0, 8)}`;
}

/** "Tutarlar birbirini tutuyor" or the difference in kuruş ("Tutarlar tutmuyor: fark 1 kuruş."). */
export function balanceText(m: Pick<OrderMoney, 'balanced' | 'difference'>): string {
  if (m.balanced) return 'Tutarlar birbirini tutuyor';
  const kurus = Math.round(Number(m.difference) * 100);
  return `Tutarlar tutmuyor: fark ${kurus.toLocaleString('tr-TR')} kuruş.`;
}

/** The total lines in a fixed order; a zero part is left out, "Tahsil edilen" is always shown. */
export function totalLines(t: OrderMoneyTotals): { label: string; amount: number }[] {
  const rows: [string, Money][] = [
    ['Tahsil edilen', t.collected], ['İade edilen', t.refunded], ['Waylo komisyonu', t.commission], ['Stopaj', t.withholding],
    ['İşletme hakedişi', t.supplierShare], ['Hizmet bedeli', t.serviceFee], ['Hâlâ emanette', t.stillHeld],
    ['Açık bilet', t.openTicket], ['Ücretli tedarikçiye', t.supplierSettlement], ['Waylo indirimi (düşülür)', t.platformDiscount],
  ];
  return rows.map(([label, v]) => ({ label, amount: Number(v ?? 0) }))
    .filter((r, i) => i === 0 || (Number.isFinite(r.amount) && r.amount !== 0));
}

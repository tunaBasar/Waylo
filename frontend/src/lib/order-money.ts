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
  /** D136 3 */
  withholdingBase?: Money | null; withholdingRate?: Money | null;
}
export interface OrderMoneyTotals {
  collected: Money; refunded: Money; commission: Money; withholding: Money; supplierShare: Money; serviceFee: Money;
  stillHeld: Money; openTicket: Money; supplierSettlement: Money; platformDiscount: Money;
  /** D145 follow-up: paid shares of a split that is not funded yet (customer money, no company's) */
  splitPending?: Money;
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
  CANCEL_NO_REFUND: 'İptal, iade yok: firmanın payı kalır',
  NO_SHOW: 'Gelmedi (no-show)',
  REDEMPTION: 'Kullanıldı',
};

/** Without an admin read of customer names: the short customer code. */
export function payerLabel(payerId: string, names?: Record<string, string>, loaded = false): string {
  return names?.[payerId] ?? (loaded ? `Silinmiş müşteri (#${payerId.slice(0, 8)})` : `Müşteri #${payerId.slice(0, 8)}`);
}

/** w2: the open split of an order for the money view: who paid, who not, until when (package-booking admin split). */
export interface AdminSplit {
  status: string; ownerDisplayName: string | null; deadlineAt: string | null; currency: string;
  shares: { shareId: string; displayName: string | null; amount: Money; currency: string | null; status: string; paidByDisplayName: string | null; paidAt: string | null }[];
}
const SHARE_STATUS: Record<string, string> = { INVITED: 'davet edildi, ödemedi', ACCEPTED: 'kabul etti, ödemedi', DECLINED: 'reddetti',
  PAID: 'ödedi', REFUNDED: 'iade edildi', CANCELLED: 'iptal' };
export const shareStatusText = (s: string) => SHARE_STATUS[s] ?? s;
const SPLIT_STATUS: Record<string, string> = { OPEN: 'açık', COMPLETED: 'tamamlandı', CANCELLED: 'iptal edildi', EXPIRED: 'süresi doldu' };
export const splitStatusText = (s: string) => SPLIT_STATUS[s] ?? s;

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
    ['Bölüşmede bekleyen', t.splitPending ?? 0],
  ];
  return rows.map(([label, v]) => ({ label, amount: Number(v ?? 0) }))
    .filter((r, i) => i === 0 || (Number.isFinite(r.amount) && r.amount !== 0));
}

/** Ledger descriptions the payment service writes (English or Turkish text of the entry) in Turkish for the admin. */
export const LEDGER_DESCRIPTION_LABEL: Record<string, string> = {
  'capture into escrow': 'Ödeme emanete alındı',
  // D145 follow-up: the pending share entries are written in Turkish already; listed so they are never shown as unknown
  'Bölüşmede bekleyen pay': 'Bölüşmede bekleyen pay',
  'Bölüşme tamamlandı, emanete geçti': 'Bölüşme tamamlandı, emanete geçti',
  'Bölüşme bitti, pay iade edildi': 'Bölüşme bitti, pay iade edildi',
  'release to supplier': 'Tedarikçiye serbest bırakıldı',
  'release to supplier (non-refundable cancellation)': 'Tedarikçiye serbest bırakıldı (iadesiz iptal)',
  'release to supplier (no-show)': 'Tedarikçiye serbest bırakıldı (gelmedi)',
  'refund to customer': 'Müşteriye iade',
  'refund to customer (cancellation)': 'Müşteriye iade (iptal)',
  'refund to customer (late bus cancellation, split bill)': 'Müşteriye iade (geç otobüs iptali, bölüşülen hesap)',
  'refund to customer (hold confirm failed)': 'Müşteriye iade (ayırma onaylanamadı)',
  'refund to customer (airline cancellation quote)': 'Müşteriye iade (havayolu iptali)',
  'open ticket (late bus cancellation)': 'Açık bilet (geç otobüs iptali)',
  'open ticket used': 'Açık bilet kullanıldı',
  'open ticket expired': 'Açık bilet süresi doldu',
  'service fee (platform revenue)': 'Hizmet bedeli (platform geliri)',
  'service fee refund': 'Hizmet bedeli iadesi',
  'settled to paid supplier (ticketed)': 'Ücretli tedarikçiye ödendi (bilet kesildi)',
  'settled to paid supplier (ticketed), refused seat refunded to customer': 'Ücretli tedarikçiye ödendi, reddedilen koltuk müşteriye iade edildi',
  'iyzico aktarımı': 'iyzico aktarımı',
  'stopaj ters kaydı (aynı ay iade)': 'Stopaj ters kaydı (aynı ay iade)',
  // D136 3: supplier balance (paid suppliers) rows
  'ticket payout': 'Bilet bedeli tedarikçiye ödendi',
  'supplier refund': 'Tedarikçiden iade alındı',
};

/** Turkish text of a ledger description; unknown ones say "Diğer hareket" and keep the raw text as `title`. */
export function ledgerDescription(raw: string | null | undefined): { text: string; title?: string } {
  if (!raw) return { text: '-' };
  const known = LEDGER_DESCRIPTION_LABEL[raw];
  return known ? { text: known } : { text: 'Diğer hareket', title: raw };
}

/** D136 3: how commission and withholding are computed, in one sentence under the order summary. */
export const MONEY_FORMULA_TEXT = 'Komisyon, müşterinin ödediği brüt tutardan (vergiler dahil) oranla hesaplanır. Stopaj, KDV ve konaklama vergisi düşülmüş matrahtan hesaplanır. Hakediş = brüt − komisyon − stopaj.';

/** D136 3: taxes inside an item's price: charged − the withholding base (VAT, for a hotel also the accommodation tax). Null without a base. */
export function itemTaxLine(it: Pick<OrderMoneyItem, 'vertical' | 'charged'> & { withholdingBase?: Money | null }, fmt: (v: number) => string): string | null {
  if (it.withholdingBase == null || it.charged == null) return null;
  const base = Number(it.withholdingBase);
  const taxes = Math.round((Number(it.charged) - base) * 100) / 100;
  if (!(taxes > 0)) return null;
  const kind = it.vertical === 'HOTEL' ? 'KDV ve konaklama vergisi' : 'KDV';
  return `${kind} ${fmt(taxes)}, vergisiz matrah ${fmt(base)}`;
}

/** D136 6: why a paid item is still in escrow and what opens it (the dates are in the item line of the order). */
export function heldReason(vertical: string): string {
  switch (vertical) {
    case 'HOTEL': return 'Emanette: misafir otele giriş yapınca (QR okutulunca) açılır';
    case 'CAR': return 'Emanette: müşteri aracı teslim alınca açılır';
    case 'BUS': return 'Emanette: yolcu binişte QR okutunca açılır';
    case 'TOUR': return 'Emanette: katılımcı tur kalkışında QR okutunca açılır';
    case 'FLIGHT': return 'Emanette: bilet kesilince açılır';
    default: return 'Emanette: hizmet kullanılınca açılır';
  }
}

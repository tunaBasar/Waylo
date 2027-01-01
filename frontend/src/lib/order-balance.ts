/**
 * Paid, refunded and remaining of an order after some items were cancelled (persona i2: the head kept the full amount).
 * Twin of mobile/src/features/orders/balance.ts. Pure, import-free, unit tested.
 */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export interface BalanceItem { cancelOutcome?: string | null; refundAmount?: number | null }
export interface OrderBalance { paid: number; refunded: number; remaining: number }

/** Null while nothing went back; else the three amounts to the kuruş. */
export function orderBalance(order: { totalAmount: number; items?: BalanceItem[] | null }): OrderBalance | null {
  const kurus = (order.items ?? []).reduce((s, i) => s + (i.cancelOutcome === 'REFUND' && i.refundAmount != null && i.refundAmount > 0 ? Math.round(i.refundAmount * 100) : 0), 0);
  if (kurus <= 0) return null;
  const paid = Math.round(order.totalAmount * 100);
  return { paid: paid / 100, refunded: kurus / 100, remaining: Math.max(0, paid - kurus) / 100 };
}

/** "Ödenen ₺28.757,75 · İade edilen ₺13.800,00 · Kalan ₺14.957,75" */
export function orderBalanceText(b: OrderBalance, fmt: (v: number) => string, t: TFn = trT): string {
  return [t('Ödenen: {amount}', { amount: fmt(b.paid) }), t('İade edilen: {amount}', { amount: fmt(b.refunded) }), t('Kalan: {amount}', { amount: fmt(b.remaining) })].join(' · ');
}

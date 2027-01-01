/**
 * COMPANY-CANCEL-HELP-CONTRACT.md 4 (D139): the support case view shows the order as it is now, with the time of the last
 * change ("Otel 05:17'de müşteri tarafından iptal edildi"), and the reply is held back when the order changed while it was
 * written. Admin screens stay Turkish (DECISIONS-3112 9.3).
 */
export interface NowItem { id: string; vertical: string; description: string; cancelOutcome?: string | null; cancelledBy?: string | null; cancelledAt?: string | null }
export interface NowOrder { id: string; status: string; items: NowItem[] }

const NAME: Record<string, string> = { HOTEL: 'Otel', CAR: 'Araç', BUS: 'Otobüs bileti', FLIGHT: 'Uçuş', TOUR: 'Tur' };
const BY: Record<string, string> = { CUSTOMER: 'müşteri', SELLER: 'firma', WAYLO: 'Waylo' };

/** "05:17" in Istanbul time. */
export function istanbulClock(iso: string): string {
  return new Intl.DateTimeFormat('tr', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

/** Turkish locative ending of a clock time: "05:17'de", "05:30'da", "12:00'de". */
export function clockLocative(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const n = m === 0 ? h : m;
  const ones = ['da', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da'];
  const tens = ['da', 'da', 'de', 'da', 'ta', 'de'];
  return `'${n % 10 !== 0 ? ones[n % 10] : n === 0 ? 'da' : tens[Math.floor(n / 10)]}`;
}

/** One line per item: "Otel geçerli" or "Otel 05:17'de müşteri tarafından iptal edildi". */
export function itemNowLine(i: NowItem): string {
  const name = NAME[i.vertical] ?? i.vertical;
  if (!i.cancelOutcome) return `${name} geçerli: ${i.description}`;
  const by = i.cancelledBy ? BY[i.cancelledBy] : null;
  if (!i.cancelledAt) return `${name} iptal edildi${by ? ` (${by} tarafından)` : ''}: ${i.description}`;
  const c = istanbulClock(i.cancelledAt);
  return `${name} ${c}${clockLocative(c)} ${by ? `${by} tarafından ` : ''}iptal edildi: ${i.description}`;
}

/** What changes the answer: the order status and every item's outcome. */
export function orderSignature(o: NowOrder | null | undefined): string {
  if (!o) return '';
  return [o.status, ...o.items.map((i) => `${i.id}:${i.cancelOutcome ?? ''}`).sort()].join('|');
}

/**
 * y5 (Okan): the customer's own support case about an order shows its state of this moment, in the page language:
 * "Otobüs bileti: firma tarafından iptal edildi, ₺750,00 iade edildi" / "Otel: geçerli".
 */
export interface CustomerNowItem extends NowItem { refundAmount?: number | null; currency?: string | null }
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const plain: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (a, k: string) => (k in v ? String(v[k]) : a)) : s);
export function customerItemLine(i: CustomerNowItem, money: (v: number, c: string) => string, t: TFn = plain): string {
  const name = t(NAME[i.vertical] ?? i.vertical);
  if (!i.cancelOutcome) return t('{name}: geçerli', { name });
  const by = i.cancelledBy === 'SELLER' ? t('firma tarafından iptal edildi') : i.cancelledBy === 'WAYLO' ? t('Waylo tarafından iptal edildi')
    : i.cancelledBy === 'CUSTOMER' ? t('sizin tarafınızdan iptal edildi') : t('iptal edildi');
  const refund = (i.refundAmount ?? 0) > 0 && i.currency ? `, ${t('{amount} iade edildi', { amount: money(i.refundAmount ?? 0, i.currency) })}` : '';
  return `${name}: ${by}${refund}`;
}

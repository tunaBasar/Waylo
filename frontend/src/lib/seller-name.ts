/**
 * o3 (01.01.2027): one seller, two names. A hotel is sold by the hotel the guest booked and run by a company; every
 * screen, the mail, the contract and the document say "Kaleiçi Yat Limanı Pansiyon (işletmeci: Kuşkonmaz Konukevleri)".
 * Twin of mobile/src/features/legal/sellerName.ts and of notification-service text/SellerName.java.
 */
type T = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: T = (s, v) => s.replace(/\{(\w+)\}/g, (a, k: string) => (v && k in v ? String(v[k]) : a));

export function sellerWithOperator(place: string | null | undefined, operator: string | null | undefined, t: T = fill): string | null {
  const p = place?.trim() || null;
  const o = operator?.trim() || null;
  if (!p) return o;
  if (!o || o.toLocaleLowerCase('tr') === p.toLocaleLowerCase('tr')) return p;
  return t('{place} (işletmeci: {operator})', { place: p, operator: o });
}

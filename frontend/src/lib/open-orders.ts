// Abuse check 01.01.2027: package-booking refuses a new order while the customer has N unpaid orders with live holds
// (422 TOO_MANY_OPEN_ORDERS, details.max). Byte-identical twins: frontend/src/lib/open-orders.ts and mobile/src/features/orders/openOrders.ts.
// No imports on purpose (node tests load it as is); the inline default keeps the Turkish output.

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export const TOO_MANY_OPEN_ORDERS = 'TOO_MANY_OPEN_ORDERS';
export const OPEN_ORDERS_TEXT = 'Ödeme bekleyen {count} siparişiniz var. Yeni sipariş için birini ödeyin ya da iptal edin.';
export const OPEN_ORDERS_LINK_TEXT = 'Seyahatlerime git';

/** The customer text of the refusal, or null for any other error. `details` is the error body's details (max). */
export function openOrdersText(code: string | null | undefined, details: unknown, t: TFn = trT): string | null {
  if (code !== TOO_MANY_OPEN_ORDERS) return null;
  const raw = details && typeof details === 'object' ? (details as Record<string, unknown>).max : undefined;
  const max = typeof raw === 'number' && raw > 0 ? raw : 5;
  return t(OPEN_ORDERS_TEXT, { count: max });
}

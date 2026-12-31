import type { Order } from '@/api';
import { displayItemText, verticalText } from '@/features/format';

/** Order list line: "Otel · <description>" of the first item, plus "N kalem" when there are several. */
export function orderSummary(o: Pick<Order, 'items'>): { title: string | null; count: string | null } {
  const items = o.items ?? [];
  if (items.length === 0) return { title: null, count: null };
  const first = items[0];
  const title = first.description ? `${verticalText(first.vertical)} · ${displayItemText(first.description)}` : verticalText(first.vertical);
  return { title, count: items.length > 1 ? `${items.length} kalem` : null };
}

/** Screen reader label of an order card: the visible title ("Uçuş · ZZ1421 IST-AYT, ..." and "2 kalem") first, then the order, status and total. */
export function orderCardLabel(o: Pick<Order, 'items' | 'id'>, status: string, total: string): string {
  const sum = orderSummary(o);
  return [sum.title, sum.count, `Sipariş ${o.id.slice(0, 8)}`, status, total].filter(Boolean).join(', ');
}

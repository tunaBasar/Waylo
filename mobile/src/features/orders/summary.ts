import type { Order } from '@/api';
import { displayItemText, verticalText } from '@/features/format';

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fillT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** Order list line: "Otel · <description>" of the first item, plus "N kalem" when there are several. */
export function orderSummary(o: Pick<Order, 'items'>, t: TFn = fillT): { title: string | null; count: string | null } {
  const items = o.items ?? [];
  if (items.length === 0) return { title: null, count: null };
  const first = items[0];
  const title = first.description ? `${verticalText(first.vertical, t)} · ${displayItemText(first.description, t)}` : verticalText(first.vertical, t);
  return { title, count: items.length > 1 ? t('{count} kalem', { count: items.length }) : null };
}

/** Screen reader label of an order card: the visible title ("Uçuş · ZZ1421 IST-AYT, ..." and "2 kalem") first, then the order, status and total. */
export function orderCardLabel(o: Pick<Order, 'items' | 'id'>, status: string, total: string, t: TFn = fillT): string {
  const sum = orderSummary(o, t);
  return [sum.title, sum.count, t('Sipariş {id}', { id: o.id.slice(0, 8) }), status, total].filter(Boolean).join(', ');
}

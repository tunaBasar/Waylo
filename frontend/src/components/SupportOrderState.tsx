'use client';

/** y5 (Okan): above a customer's support case about an order, the order as it is now (from his own order, read only). */
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import { customerItemLine, type CustomerNowItem } from '@/lib/support-order-now';

export function SupportOrderState({ orderId }: { orderId: string | null | undefined }) {
  const { t, locale } = useT();
  const [order, setOrder] = useState<{ id: string; items: CustomerNowItem[] } | null>(null);
  useEffect(() => {
    if (!orderId) return;
    let live = true;
    api.get<{ id: string; items: CustomerNowItem[] }>(`/api/orders/${encodeURIComponent(orderId)}`)
      .then((r) => { if (live) setOrder(r.data ?? null); })
      .catch(() => { if (live) setOrder(null); });
    return () => { live = false; };
  }, [orderId]);
  if (!orderId || !order || order.id !== orderId) return null;
  const money = (v: number, c: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).format(v);
  return (
    <section className="rounded-xl border border-outline-variant bg-surface-container-low p-3 text-sm" data-testid="support-order-state">
      <h3 className="font-semibold text-on-surface">{t('Siparişinizin şu anki durumu (#{code})', { code: orderId.slice(0, 8) })}</h3>
      <ul className="mt-1 space-y-1">
        {order.items.map((i) => <li key={i.id} className="text-on-surface">{customerItemLine(i, money, t)}</li>)}
      </ul>
    </section>
  );
}

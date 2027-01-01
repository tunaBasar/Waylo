'use client';

import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';
import { orderItemPolicyText } from '@/lib/cancellation';
import { displayItemText } from '@/lib/order-text';
import { sellerFacts, type SellerItem } from '@/lib/seller-facts';
import { ORDER_SUMMARY_KIND, ORDER_SUMMARY_TEXTS } from '@/lib/order-summary';

export interface SummaryItem extends SellerItem {
  description: string; subtotal: number; currency: string;
  cancellationPolicy?: string | null; cancelFreeHoursBefore?: number | null; freeCancellationUntil?: string | null;
}
export interface SummaryOrder { id: string; totalAmount: number; currency: string; items?: SummaryItem[] | null }

/**
 * Foreign tourists (i7, 01.01): what is accepted before paying is Turkish and binding, so a short summary of THIS order,
 * built only from the order's data, stands above the box and on top of the contract page: who sells what, the total in
 * lira with the approximate amount, the cancellation rule of each item, how the refund comes and where to write. It makes
 * no promise of its own. Reader's language; in English it ends with "The Turkish text is binding."
 */
export function OrderSummary({ order }: { order: SummaryOrder }) {
  const { t, lang, locale } = useT();
  const items = order.items ?? [];
  const [sellers, setSellers] = useState<Record<string, { provider: string | null }>>({});
  const ids = items.map(i => i.id).join(',');
  useEffect(() => {
    let alive = true;
    void sellerFacts(items, undefined, t).then(f => { if (alive) setSellers(f); }).catch(() => {});
    return () => { alive = false; };
    // the item ids decide; the array itself is new on every render
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const money = (v: number, c: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).format(v);
  return (
    <section aria-labelledby={`summary-${order.id}`} className="space-y-2 rounded-xl border border-outline-variant bg-surface-container-lowest p-3 text-sm text-on-surface"
      data-testid="order-summary">
      <h3 id={`summary-${order.id}`} className="font-semibold">{t(ORDER_SUMMARY_TEXTS.title)}</h3>
      <ul className="space-y-2">
        {items.map(i => {
          const provider = sellers[i.id]?.provider;
          return (
            <li key={i.id} className="space-y-0.5">
              <p className="font-medium">{`${t(ORDER_SUMMARY_KIND[i.vertical] ?? 'Hizmet')}: ${displayItemText(i.description, t)}`}</p>
              {provider && <p className="text-on-surface-variant">{t(i.vertical === 'BUS' ? ORDER_SUMMARY_TEXTS.busCarrier : ORDER_SUMMARY_TEXTS.seller, { name: provider })}</p>}
              <p className="text-on-surface-variant">{orderItemPolicyText(i, new Date(), t)}</p>
            </li>
          );
        })}
      </ul>
      <p className="font-semibold">
        {t(ORDER_SUMMARY_TEXTS.total, { amount: money(order.totalAmount, order.currency) })} <ApproxForeign amount={order.totalAmount} />
      </p>
      <p className="text-on-surface-variant">{t(ORDER_SUMMARY_TEXTS.refund)}</p>
      <p className="text-on-surface-variant">{t(ORDER_SUMMARY_TEXTS.contact)}</p>
      {lang !== 'tr' && <p className="font-semibold" data-testid="order-summary-binding">{t(ORDER_SUMMARY_TEXTS.binding)}</p>}
    </section>
  );
}

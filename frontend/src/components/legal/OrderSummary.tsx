'use client';

import { specialRequestsApi } from '@/lib/special-requests';
import { ArrivalSummaryLines } from '@/components/hotel/HotelArrivalFacts';
import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';
import { orderItemPolicyText } from '@/lib/cancellation';
import { displayItemText } from '@/lib/order-text';
import { sellerFacts, type SellerItem } from '@/lib/seller-facts';
import { ORDER_SUMMARY_KIND, ORDER_SUMMARY_TEXTS, splitRoomNumbers, summaryItemLines, summaryRefundLines, summaryOrderLines, type SummaryFormat, type SummaryLineFacts, type SummaryLineItem } from '@/lib/order-summary';
import { orderInvoiceTitle, orderSummaryFacts, type FactsItem } from '@/lib/order-summary-facts';

export interface SummaryItem extends Omit<SellerItem, 'flight'>, Omit<SummaryLineItem, 'flight'>, FactsItem {
  flight?: (NonNullable<SellerItem['flight']> & NonNullable<SummaryLineItem['flight']>) | null;
  description: string; subtotal: number; currency: string;
  cancellationPolicy?: string | null; cancelFreeHoursBefore?: number | null; freeCancellationUntil?: string | null;
}
export interface SummaryOrder { id: string; totalAmount: number; currency: string; status?: string; holdExpiresAt?: string | null; items?: SummaryItem[] | null }

/** Local "yyyy-MM-ddTHH:mm" (pickup, departure) as written; an instant (with Z or offset) in Istanbul time. */
export function summaryFormat(locale: string, money: (v: number, c: string) => string): SummaryFormat {
  const day = (iso: string) => {
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
  };
  const dateTime = (v: string) => {
    const instant = /(Z|[+-]\d{2}:?\d{2})$/.test(v);
    const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(v);
    const date = instant ? new Date(v) : m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : new Date(NaN);
    if (Number.isNaN(date.getTime())) return v;
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: instant ? 'Europe/Istanbul' : 'UTC' }).format(date);
  };
  return { day, dateTime, money };
}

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
  // y4: one item per room (split rooms): each room's typed names come from its special request row
  const hotelCount = items.filter(x => x.vertical === 'HOTEL').length;
  const [splitNames, setSplitNames] = useState<Record<string, string[]>>({});
  const roomNumbers = splitRoomNumbers(items);
  useEffect(() => {
    if (hotelCount < 2) return;
    let alive = true;
    specialRequestsApi.forOrder(order.id).then(r => {
      if (!alive) return;
      const m: Record<string, string[]> = {};
      for (const row of r.data ?? []) if (row.guestNames?.[0]?.length) m[row.orderItemId] = row.guestNames[0];
      setSplitNames(m);
    }).catch(() => {});
    return () => { alive = false; };
  }, [order.id, hotelCount]);
  useEffect(() => {
    let alive = true;
    void sellerFacts(items, undefined, t).then(f => { if (alive) setSellers(f); }).catch(() => {});
    return () => { alive = false; };
    // the item ids decide; the array itself is new on every render
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const money = (v: number, c: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).format(v);
  const [facts, setFacts] = useState<Record<string, SummaryLineFacts>>({});
  const [invoiceTitle, setInvoiceTitle] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void orderSummaryFacts(items, t, money).then(f => { if (alive) setFacts(f); }).catch(() => {});
    void orderInvoiceTitle(order.id).then(v => { if (alive) setInvoiceTitle(v); });
    return () => { alive = false; };
    // the item ids and the language decide
  }, [ids, lang, order.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const fmt = summaryFormat(locale, money);
  const orderLines = summaryOrderLines({ invoiceTitle, payUntil: null }, t, fmt) // i6-2: the pay-by time is said once, next to the pay button (Istanbul time);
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
              {summaryItemLines(i, { ...(facts[i.id] ?? {}), roomNames: splitNames[i.id] ?? null, roomNumber: roomNumbers[i.id] ?? null }, t, fmt).map((line, k) => (
                <p key={k} className="text-on-surface-variant" data-testid="order-summary-line">{line}</p>
              ))}
              {provider && <p className="text-on-surface-variant">{t(i.vertical === 'BUS' ? ORDER_SUMMARY_TEXTS.busCarrier : ORDER_SUMMARY_TEXTS.seller, { name: provider })}</p>}
              {i.vertical === 'HOTEL' && <ArrivalSummaryLines hotelId={i.hotelId} />}
              <p className="text-on-surface-variant">{orderItemPolicyText(i, new Date(), t)}</p>
            </li>
          );
        })}
      </ul>
      <p className="font-semibold">
        {t(ORDER_SUMMARY_TEXTS.total, { amount: money(order.totalAmount, order.currency) })} <ApproxForeign amount={order.totalAmount} />
      </p>
      {orderLines.map((line, k) => <p key={k} className="font-medium" data-testid="order-summary-order-line">{line}</p>)}
      {summaryRefundLines(order, t, d => displayItemText(d, t)).map(l => <p key={l} className="text-on-surface-variant" data-testid="order-summary-refund">{l}</p>)}
      <p className="text-on-surface-variant">{t(ORDER_SUMMARY_TEXTS.contact)}</p>
      {lang !== 'tr' && <p className="font-semibold" data-testid="order-summary-binding">{t(ORDER_SUMMARY_TEXTS.binding)}</p>}
    </section>
  );
}

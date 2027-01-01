'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { itemOutcomeText } from '@/lib/cancellation';
import {
  companyCancelWho, declinedRequestAction, dependentItems, dependentText, isCompanyCancel, searchAction, webHref, type HelpItem,
} from '@/lib/company-cancel-help';
import { specialRequestsApi, type SpecialRequestView } from '@/lib/special-requests';
import { useT } from '@/lib/i18n-context';

interface Item extends HelpItem {
  refundAmount?: number | null;
  openTicketCode?: string | null;
  currency: string;
}

const BUTTON = 'inline-flex min-h-11 items-center rounded-xl bg-primary px-4 py-2 font-semibold text-on-primary active:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/**
 * COMPANY-CANCEL-HELP-CONTRACT.md (D139): under an order with an item cancelled by the company or Waylo, what happened,
 * what happens with the money (the refund text of the item line) and what the customer can do now. Items of the same order
 * that the cancelled trip led to are named with their free cancellation time and the existing cancel button
 * (cancelButton). z7: the same block when the company declined a special request of an active item (the answer, the free
 * cancellation time, the cancel button with its real refund, a search for another hotel). Nothing is cancelled by itself.
 */
export function CompanyCancelHelp({ items, cancelButton, orderId, orderStatus }: {
  items: Item[] | null | undefined; cancelButton?: (item: Item) => ReactNode; orderId?: string; orderStatus?: string;
}) {
  const { t, locale } = useT();
  const cancelled = (items ?? []).filter(isCompanyCancel);
  const [cities, setCities] = useState<Record<string, string | undefined>>({});
  const [requests, setRequests] = useState<SpecialRequestView[]>([]);
  const askable = orderStatus === 'CONFIRMED' && !!orderId && (items ?? []).some((i) => !i.cancelOutcome && ['HOTEL', 'CAR', 'BUS', 'TOUR'].includes(i.vertical));
  useEffect(() => {
    if (!askable || !orderId) return;
    let live = true;
    specialRequestsApi.forOrder(orderId).then((r) => { if (live) setRequests(r.data ?? []); }).catch(() => { /* no block without the answer */ });
    return () => { live = false; };
  }, [askable, orderId]);
  const declined = (items ?? []).filter((i) => !i.cancelOutcome && requests.some((r) => r.orderItemId === i.id && r.status === 'DECLINED'));
  const wanted = (items ?? []).filter((i) => (i.vertical === 'HOTEL' && i.hotelId) || (i.vertical === 'CAR' && i.pickupBranchId));
  const key = cancelled.length || declined.length ? wanted.map((i) => i.id).join(',') : '';
  useEffect(() => {
    if (!key) return;
    let live = true;
    for (const i of wanted) {
      const url = i.vertical === 'HOTEL' ? `/api/hotels/${encodeURIComponent(i.hotelId!)}` : `/api/car-branches/${encodeURIComponent(i.pickupBranchId!)}`;
      api.get<{ city?: string | null }>(url)
        .then((r) => { if (live && r.data?.city) setCities((c) => ({ ...c, [i.id]: r.data.city ?? undefined })); })
        .catch(() => { /* the city stays unknown: the item is not named and the hotel search is not offered */ });
    }
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!cancelled.length && !declined.length) return null;
  // y5: once everything of the order is cancelled (the hotel too) there is nothing left to act on: the box goes
  if ((items ?? []).length > 0 && (items ?? []).every((i) => !!i.cancelOutcome)) return null;
  const money = (v: number, c: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).format(v);
  const now = new Date();
  return (
    <section className="mt-3 space-y-3 rounded-xl border border-outline-variant bg-surface-container p-3 text-sm" data-testid="company-cancel-help"
      aria-labelledby="company-cancel-help-title">
      <h3 id="company-cancel-help-title" className="font-semibold text-on-surface">{t('Şimdi ne yapabilirsiniz?')}</h3>
      {cancelled.map((c) => {
        const action = searchAction(c, cities[c.id], t);
        const deps = dependentItems(items ?? [], c, cities);
        return (
          <div key={c.id} className="space-y-1" data-testid="company-cancel-item">
            {companyCancelWho(c, t).map((l) => <p key={l} className="text-on-surface">{l}</p>)}
            <p className="num text-on-surface-variant" data-testid="company-cancel-money">
              {itemOutcomeText(c.cancelOutcome ?? '', money(c.refundAmount ?? 0, c.currency), c.openTicketCode, t)}
            </p>
            {action && <Link href={webHref(action)} data-testid="company-cancel-search" className={BUTTON}>{action.label}</Link>}
            {deps.map((d) => (
              <div key={d.id} className="space-y-1 rounded-lg bg-surface-container-lowest p-2" data-testid="company-cancel-dependent">
                <p className="text-on-surface">{dependentText(d, now, locale, t)}</p>
                {cancelButton?.(d)}
              </div>
            ))}
          </div>
        );
      })}
      {declined.map((d) => {
        const row = requests.find((r) => r.orderItemId === d.id);
        const action = declinedRequestAction(d, row?.text, cities[d.id], t);
        return (
          <div key={d.id} className="space-y-1" data-testid="company-declined-request">
            <p className="text-on-surface">{row?.answerNote ? t('Firma özel isteğinizi karşılayamıyor: {note}', { note: row.answerNote }) : t('Firma özel isteğinizi karşılayamıyor.')}</p>
            <p className="text-on-surface">{dependentText(d, now, locale, t)}</p>
            {cancelButton?.(d)}
            {action && <Link href={webHref(action)} data-testid="company-cancel-search" className={BUTTON}>{action.label}</Link>}
          </div>
        );
      })}
    </section>
  );
}

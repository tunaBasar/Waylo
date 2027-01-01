'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { displayItemText } from '@/lib/order-text';
import { useT } from '@/lib/i18n-context';
import {
  AFTER_TRIP_TEXT, BLOCKED_TEXT, CANCEL_AND_REFUND_TEXT, INVITE_TEXT, PAID_SHARE_TEXT, UNPAID_TEXT,
  NOTHING_AHEAD_TEXT, freeCancelLine, nothingAhead, openOrderLine, paidTripsHeadline, pointsLostText, type OpenBusiness,
} from '@/lib/account-closing';

interface Preview { cancellable: boolean; blockedReason: string | null; currency: string; totalRefund: number }

const money = (v: number, c: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: c }).format(v);

/** D144 1: what is open before the account can be closed, from the server; the refund of each paid order from its cancel preview. */
export function ClosingOverview({ business, points, onLater }: { business: OpenBusiness; points: number; onLater?: () => void }) {
  const { t } = useT();
  const [previews, setPreviews] = useState<Record<string, Preview | null>>({});

  useEffect(() => {
    let alive = true;
    for (const o of business.paidFuture) {
      api.get<Preview>(`/api/orders/${encodeURIComponent(o.orderId)}/cancellation-preview`)
        .then(r => { if (alive) setPreviews(p => ({ ...p, [o.orderId]: r.data })); })
        .catch(() => { if (alive) setPreviews(p => ({ ...p, [o.orderId]: null })); });
    }
    return () => { alive = false; };
  }, [business]);

  const invites = business.splits.filter(s => s.role === 'PAYER' && s.shareStatus !== 'PAID');
  const paidShares = business.splits.filter(s => s.role === 'PAYER' && s.shareStatus === 'PAID');
  const lost = pointsLostText(points);
  const nothing = nothingAhead(business);
  const headline = paidTripsHeadline(business, t);
  const fmt = (v: number, c: string) => money(v, c);

  return (
    <div className="space-y-3 text-xs" data-testid="closing-overview">
      {headline && <p className="font-semibold text-on-surface" data-testid="closing-headline">{headline}</p>}
      {business.blocking && <p role="alert" className="font-semibold text-error">{t(BLOCKED_TEXT)}</p>}
      {business.paidFuture.map(o => {
        const p = previews[o.orderId];
        return (
          <div key={o.orderId} className="rounded-xl bg-surface-container-lowest p-3" data-testid="closing-paid-order">
            <p className="font-medium text-on-surface"><Link href={`/orders#order-${o.orderId}`} className="underline">{openOrderLine(o, line => displayItemText(line, t))}</Link></p>
            {freeCancelLine(o.freeCancelUntil, t) && <p className="text-on-surface-variant" data-testid="closing-free-cancel">{freeCancelLine(o.freeCancelUntil, t)}</p>}
            {p === undefined ? <p className="text-on-surface-variant">{t('İade tutarı hesaplanıyor...')}</p>
              : p === null ? <p className="text-on-surface-variant">{t('İade tutarı şu an alınamadı; sipariş sayfasında görebilirsiniz.')}</p>
              : p.cancellable ? <p className="text-on-surface">{t('Şimdi iptal ederseniz iade: {amount}', { amount: money(p.totalRefund, p.currency) })}</p>
              : <p className="text-on-surface-variant">{p.blockedReason ?? t('Bu sipariş artık iptal edilemez.')}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              <Link href={`/orders#order-${o.orderId}`} className="inline-flex min-h-11 items-center rounded-lg bg-error px-3 font-medium text-on-error">{t(CANCEL_AND_REFUND_TEXT)}</Link>
              {onLater && <button type="button" onClick={onLater} className="min-h-11 rounded-lg bg-surface-container px-3 font-medium text-on-surface">{t(AFTER_TRIP_TEXT)}</button>}
            </div>
          </div>
        );
      })}
      {(business.refunds ?? []).map(r => (
        <p key={`${r.orderId}-${r.refundedAt}`} className="text-on-surface" data-testid="closing-refund">
          <Link href={`/orders#order-${r.orderId}`} className="underline">{t('{amount} iade edildi (#{code}). Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir; bu, hesabınızı kapatmanıza engel değildir. Hesabınız kapandıktan sonra sormak isterseniz İletişim sayfasındaki adrese sipariş numarası #{code} ile yazın.', { amount: fmt(r.amount, r.currency), code: r.code })}</Link>
        </p>
      ))}
      {paidShares.length > 0 && <p className="text-error">{t(PAID_SHARE_TEXT)}</p>}
      {business.unpaid.length > 0 && <p className="text-on-surface-variant">{t(UNPAID_TEXT)} {business.unpaid.map(o => openOrderLine(o, line => displayItemText(line, t))).join('; ')}</p>}
      {invites.length > 0 && <p className="text-on-surface-variant">{t(INVITE_TEXT)}</p>}
      {lost && <p className="text-on-surface-variant" data-testid="closing-points">{t('{count} puanınız hesabınızla birlikte kaybolur.', { count: points.toLocaleString('tr-TR') })}</p>}
      {nothing && <p className="text-on-surface-variant" data-testid="closing-nothing">{t(NOTHING_AHEAD_TEXT)}</p>}
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import {
  QUEUE_REFUND_NOTE, adminProfileApi, queueTotal, type ReconciliationQueue,
} from '@/lib/payout-profile';
import { reconciliationLabel, shortId, reconciliationExplain } from '@/lib/reconciliation';
import { formatMoney } from '@/lib/partner-car';
import { formatDate } from '@/lib/utils';
import { EmptyState, LoadingRows, Section } from '@/components/panel';

/** iyzico queue of the admin "Ödemeler" page (IYZICO-CONTRACT 5): PROCESSING intents, MANUAL_REVIEW rows, REFUND_NEEDS_ADMIN items. */
/** reload: a new value fetches again (a finding closed with a note leaves the queue at once). */
export function ReconciliationQueueSection({ reload = 0 }: { reload?: number } = {}) {
  const [queue, setQueue] = useState<ReconciliationQueue | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    adminProfileApi.queue()
      .then(r => { if (!cancelled) setQueue({ processingIntents: r.data?.processingIntents ?? [], manualReviews: r.data?.manualReviews ?? [], refundNeedsAdmin: r.data?.refundNeedsAdmin ?? [] }); })
      .catch(e => { if (!cancelled) setError(e instanceof ApiError ? e.message : 'Ödeme kuyruğu yüklenemedi'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reload]);

  const money = (a?: number | null, c?: string | null) => (a == null ? '' : c ? formatMoney(a, c) : a.toFixed(2));
  const when = (d?: string | null) => (d ? formatDate(d) : '');

  return (
    <div data-testid="recon-queue">
    <Section id="recon-queue" title="Ödeme kuyruğu" bodyClassName="space-y-3">
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {loading ? <LoadingRows rows={2} /> : queue && queueTotal(queue) === 0 ? (
        <EmptyState bare icon="task_alt" title="Bekleyen ödeme işi yok." />
      ) : queue ? (
        <div className="space-y-4">
          <QueueGroup title="İncelenen ödemeler" testId="recon-processing" empty="Fraud incelemesindeki ödeme yok." count={queue.processingIntents.length}>
            {queue.processingIntents.map(i => (
              <li key={i.intentId} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span>Sipariş {shortId(i.orderId)} · Ödeme {shortId(i.intentId)}</span>
                <span className="text-on-surface-variant">
                  {money(i.amount, i.currency)}{i.providerFee != null ? ` · iyzico kesintisi ${money(i.providerFee, i.currency)}` : ''}{i.createdAt ? ` · ${when(i.createdAt)}` : ''}
                </span>
              </li>
            ))}
          </QueueGroup>
          <QueueGroup title="Manuel inceleme" testId="recon-manual" empty="Manuel inceleme bekleyen kayıt yok." count={queue.manualReviews.length}>
            {queue.manualReviews.map(r => (
              <li key={r.id} className="py-2 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span>{r.orderId ? `Sipariş ${shortId(r.orderId)}` : `Kayıt ${shortId(r.id)}`}{r.status ? ` · ${reconciliationLabel(r.status)}` : ''}</span>
                  <span className="text-on-surface-variant">{when(r.createdAt)}</span>
                </div>
                {r.detail && <p className="text-xs text-on-surface-variant">{reconciliationExplain(r.status ?? 'MANUAL_REVIEW', r.detail).what}</p>}
                {r.detail && (
                  <details className="text-xs"><summary className="cursor-pointer text-on-surface-variant">Teknik ayrıntı</summary><span className="block opacity-70" lang="en">{r.detail}</span></details>
                )}
              </li>
            ))}
          </QueueGroup>
          <QueueGroup title="Yönetici iadesi gereken kalemler" testId="recon-refund" empty="Yönetici iadesi bekleyen kalem yok." count={queue.refundNeedsAdmin.length}>
            {queue.refundNeedsAdmin.map(x => (
              <li key={x.orderItemId} className="py-2 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span>{x.orderId ? `Sipariş ${shortId(x.orderId)}` : `Kalem ${shortId(x.orderItemId)}`} · {money(x.amount, x.currency)}</span>
                  <span className="text-on-surface-variant">{when(x.createdAt)}</span>
                </div>
                <p className="text-xs font-medium text-error">{QUEUE_REFUND_NOTE}</p>
                {x.detail && <p className="text-xs text-on-surface-variant">{x.detail}</p>}
              </li>
            ))}
          </QueueGroup>
        </div>
      ) : null}
    </Section>
    </div>
  );
}

function QueueGroup({ title, testId, count, empty, children }: { title: string; testId: string; count: number; empty: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-outline-variant p-4" data-testid={testId}>
      <h3 className="text-sm font-semibold text-on-surface">{title} (<span className="tabular-nums">{count}</span>)</h3>
      {count === 0 ? <p className="mt-1 text-xs text-on-surface-variant">{empty}</p> : <ul className="mt-1 divide-y divide-outline-variant/40">{children}</ul>}
    </div>
  );
}

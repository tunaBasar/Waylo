'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import {
  QUEUE_REFUND_NOTE, adminProfileApi, queueTotal, type ReconciliationQueue,
} from '@/lib/payout-profile';
import { reconciliationLabel, shortId } from '@/lib/reconciliation';
import { formatMoney } from '@/lib/partner-car';
import { formatDate } from '@/lib/utils';

/** iyzico queue of the admin "Ödemeler" page (IYZICO-CONTRACT 5): PROCESSING intents, MANUAL_REVIEW rows, REFUND_NEEDS_ADMIN items. */
export function ReconciliationQueueSection() {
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
  }, []);

  const money = (a?: number | null, c?: string | null) => (a == null ? '' : c ? formatMoney(a, c) : a.toFixed(2));
  const when = (d?: string | null) => (d ? formatDate(d) : '');

  return (
    <section className="mt-6 space-y-3" data-testid="recon-queue">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight flex items-center gap-2">
        <span aria-hidden="true" className="material-symbols-outlined text-primary">pending_actions</span>
        Ödeme kuyruğu
      </h2>
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {loading ? <p className="text-sm text-on-surface-variant">Yükleniyor…</p> : queue && queueTotal(queue) === 0 ? (
        <p className="text-sm text-on-surface-variant">Bekleyen ödeme işi yok.</p>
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
                {r.detail && <p className="text-xs text-on-surface-variant">{r.detail}</p>}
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
    </section>
  );
}

function QueueGroup({ title, testId, count, empty, children }: { title: string; testId: string; count: number; empty: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-surface-container-lowest p-4" data-testid={testId}>
      <h3 className="text-sm font-semibold text-on-surface">{title} ({count})</h3>
      {count === 0 ? <p className="mt-1 text-xs text-on-surface-variant">{empty}</p> : <ul className="mt-1 divide-y divide-outline-variant/40">{children}</ul>}
    </div>
  );
}

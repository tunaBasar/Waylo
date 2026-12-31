'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import {
  failedText, isFinalResult, MAX_RESULT_POLLS, RESULT_POLL_MS, RESULT_TEXT, resultKind, snapshotOf, statusPath,
  type PaymentSnapshot, type ResultKind,
} from '@/lib/hosted-pay';


/** Return page of the hosted payment (IYZICO-CONTRACT 3.6). The query is a hint, the state comes from the API. */
function ResultInner() {
  const { t } = useT();
  const params = useSearchParams();
  const orderId = params.get('order');
  const path = statusPath(params.get('intent'), orderId);
  const [kind, setKind] = useState<ResultKind>('pending');
  const [snap, setSnap] = useState<PaymentSnapshot>({});
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      tries += 1;
      let next: ResultKind = 'pending';
      try {
        const p = (await api.get<Record<string, unknown>>(path)).data;
        const s: PaymentSnapshot = snapshotOf(p);
        if (!alive) return;
        setSnap(s);
        next = resultKind(s);
        setKind(next);
      } catch {
        if (!alive) return;
      }
      if (isFinalResult(next) || next === 'processing') return;
      if (tries >= MAX_RESULT_POLLS) { setGaveUp(true); return; }
      timer = setTimeout(() => void poll(), RESULT_POLL_MS);
    };
    void poll();
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [path]);

  const shown: ResultKind = kind === 'pending' && gaveUp ? 'processing' : kind;
  const text = shown === 'success' ? t(RESULT_TEXT.success)
    : shown === 'processing' ? t(RESULT_TEXT.processing)
    : shown === 'expired' ? t(RESULT_TEXT.expired)
    : shown === 'failed' ? failedText(snap.failureMessage, t)
    : t(RESULT_TEXT.pending);
  const tone = shown === 'success' ? 'text-success' : shown === 'failed' || shown === 'expired' ? 'text-error' : 'text-on-surface';

  return (
    <div className="mx-auto max-w-lg space-y-4 py-12" data-testid="payment-result" data-state={shown}>
      <h1 className={`text-2xl font-semibold tracking-tight ${tone}`} role="status" aria-live="polite">{text}</h1>
      {!path && <p className="text-sm text-on-surface-variant">{t('Sipariş bilgisi bulunamadı. Siparişlerinizden ödeme durumunu görebilirsiniz.')}</p>}
      <div className="flex flex-wrap gap-2">
        {path ? (
          <Link href="/orders" data-testid="result-order-link"
            className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary">{t('Siparişi görüntüle')}</Link>
        ) : (
          <Link href="/orders" className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary">{t('Seyahatlerim')}</Link>
        )}
        {shown === 'failed' && (
          <Link href="/orders" className="min-h-11 rounded-xl bg-surface-container px-4 py-2 text-sm font-semibold text-on-surface">{t('Tekrar dene')}</Link>
        )}
      </div>
    </div>
  );
}

export default function PaymentResultPage() {
  return (
    <Suspense fallback={<p className="py-12 text-sm text-on-surface-variant">{RESULT_TEXT.pending}</p>}>
      <ResultInner />
    </Suspense>
  );
}

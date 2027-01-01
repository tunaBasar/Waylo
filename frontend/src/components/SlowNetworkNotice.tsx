'use client';

import { useEffect, useState } from 'react';
import { slowestPendingMs } from '@/lib/api';
import { useT } from '@/lib/i18n-context';

/** After this long without an answer the customer is told the connection is slow (HIZ 01.01.2027). */
export const SLOW_AFTER_MS = 8000;

/**
 * One calm line at the bottom of the window while a request has been waiting 8 s or more; it goes away with the answer.
 * Lists and pages keep their own loading state and their own "Tekrar dene" on failure; this only says why it takes long.
 */
export function SlowNetworkNotice() {
  const { t } = useT();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const tick = setInterval(() => setSlow(slowestPendingMs() >= SLOW_AFTER_MS), 1000);
    return () => clearInterval(tick);
  }, []);
  if (!slow) return null;
  return (
    <p role="status" data-testid="slow-network"
      className="fixed inset-x-4 bottom-[calc(var(--customer-bottom-bar,0px)+0.75rem)] z-50 mx-auto max-w-md rounded-full bg-inverse-surface px-4 py-2 text-center text-sm text-inverse-on-surface shadow-lg">
      {t('Bağlantınız yavaş görünüyor. Sayfa yükleniyor, lütfen bekleyin.')}
    </p>
  );
}

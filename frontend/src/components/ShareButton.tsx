'use client';

import { useEffect, useRef, useState } from 'react';
import { browserShareEnv, COPIED_MESSAGE, COPIED_VISIBLE_MS, hotelShareData, shareOrCopy, type ShareStay } from '@/lib/share';
import { useT } from '@/lib/i18n-context';

/** "Paylas" button for a hotel page: system share, else copy the link, else show it for hand copying. `stay` puts the dates and party in the link. */
export function ShareButton({ hotel, stay, className = '' }: { hotel: { id: string; name: string; city?: string | null }; stay?: ShareStay | null; className?: string }) {
  const { t } = useT();
  const [status, setStatus] = useState('');
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function onClick() {
    const data = hotelShareData(window.location.origin, hotel, stay);
    const outcome = await shareOrCopy(browserShareEnv(), data);
    if (timer.current) clearTimeout(timer.current);
    setManualUrl(outcome === 'manual' ? data.url : null);
    setStatus(outcome === 'copied' ? COPIED_MESSAGE : '');
    if (outcome === 'copied') timer.current = setTimeout(() => setStatus(''), COPIED_VISIBLE_MS);
  }

  return (
    <div className={className}>
      <button type="button" onClick={onClick}
        className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 text-sm font-medium text-primary hover:bg-primary/10">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">share</span>{' '}{t('Paylaş')}
      </button>
      <p role="status" aria-live="polite" className="text-xs text-on-surface-variant">{status}</p>
      {manualUrl && (
        <input readOnly value={manualUrl} aria-label={t('Otel bağlantısı')} onFocus={e => e.currentTarget.select()}
          className="mt-1 w-full rounded-lg border border-outline/30 bg-surface-container-lowest px-2 py-1 text-xs text-on-surface" />
      )}
    </div>
  );
}
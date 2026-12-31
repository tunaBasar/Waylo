'use client';

import { useState } from 'react';
import Link from 'next/link';
import { legalAcceptApi } from '@/lib/legal-accept';
import { useT } from '@/lib/i18n-context';
import {
  LEGAL_ACCEPT_LINK, LEGAL_ACCEPT_REQUIRED, LEGAL_ACCEPT_SAVE_ERROR, LEGAL_ACCEPT_SAVING, LEGAL_ACCEPT_SHARE_TEXT, LEGAL_ACCEPT_TEXT,
  orderContractPath,
} from '@/lib/legal-texts';

/**
 * DECISIONS-3112 6.3/6.4: the box before paying. Always starts unticked. Ticking stores the acceptance (order, user, version,
 * time, WEB) and only then reports `true`; unticking reports `false`. In a split each payer ticks it for his own share.
 */
export function LegalAcceptBox({ orderId, shareId, onChange }: {
  orderId: string; shareId?: string | null; onChange: (accepted: boolean) => void;
}) {
  const { t } = useT();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `legal-accept-${shareId ?? orderId}`;

  const toggle = async (next: boolean) => {
    setError(null);
    if (!next) { setChecked(false); onChange(false); return; }
    setBusy(true);
    try {
      await legalAcceptApi.accept(orderId, shareId);
      setChecked(true);
      onChange(true);
    } catch {
      setChecked(false);
      onChange(false);
      setError(t(LEGAL_ACCEPT_SAVE_ERROR));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1 rounded-xl bg-surface-container p-3" data-testid="legal-accept">
      <div className="flex items-start gap-3">
        <input id={id} type="checkbox" checked={checked} disabled={busy} onChange={(e) => void toggle(e.target.checked)}
          aria-describedby={`${id}-hint`} data-testid="legal-accept-box"
          className="mt-0.5 h-6 w-6 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" />
        <label htmlFor={id} className="min-h-11 text-sm text-on-surface">{t(LEGAL_ACCEPT_TEXT)}</label>
      </div>
      <p id={`${id}-hint`} className="pl-9 text-xs text-on-surface-variant">
        <Link href={orderContractPath(orderId)} target="_blank" className="inline-flex min-h-11 items-center font-semibold text-primary underline"
          data-testid="legal-accept-link">{t(LEGAL_ACCEPT_LINK)}</Link>
        {shareId ? ` ${t(LEGAL_ACCEPT_SHARE_TEXT)}` : ''}
      </p>
      {busy && <p className="pl-9 text-xs text-on-surface-variant" role="status">{t(LEGAL_ACCEPT_SAVING)}</p>}
      {error && <p className="pl-9 text-xs text-error" role="alert">{error}</p>}
      {!checked && !busy && !error && <p className="sr-only">{t(LEGAL_ACCEPT_REQUIRED)}</p>}
    </div>
  );
}

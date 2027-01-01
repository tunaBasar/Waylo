'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { legalAcceptApi } from '@/lib/legal-accept';
import { useT } from '@/lib/i18n-context';
import {
  LEGAL_ACCEPT_SAVE_ERROR, LEGAL_ACCEPT_SAVING, LEGAL_ACCEPT_SHARE_TEXT, legalAcceptTexts, orderContractPath,
} from '@/lib/legal-texts';

/**
 * DECISIONS-3112 6.3/6.4: the box before paying. Always starts unticked. Ticking stores the acceptance (order, user, version,
 * time, WEB) and only then reports `true`; unticking reports `false`. In a split each payer ticks it for his own share.
 */
export function LegalAcceptBox({ orderId, shareId, verticals = [], onChange }: {
  orderId: string; shareId?: string | null; onChange: (accepted: boolean) => void;
  /** the order's item verticals: a tour names the package tour documents (the server stores the same list) */
  verticals?: readonly string[];
}) {
  const { t } = useT();
  const docs = legalAcceptTexts(verticals);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `legal-accept-${shareId ?? orderId}`;
  // i3 (01.01.2027): only the newest click counts. A reply that comes back after a later click must not tick the box or
  // unlock the payment again; a fresh box (remount) also tells its parent "not accepted".
  const seq = useRef(0);
  // the server sees the clicks in click order: a withdraw never overtakes the acceptance it withdraws
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const queue = <T,>(call: () => Promise<T>): Promise<T> => {
    const p = chain.current.catch(() => undefined).then(call);
    chain.current = p;
    return p;
  };
  const report = useRef(onChange);
  useEffect(() => { report.current = onChange; });
  useEffect(() => { report.current(false); }, [orderId, shareId]);

  const toggle = async (next: boolean) => {
    const mine = ++seq.current;
    setError(null);
    if (!next) {
      setChecked(false);
      report.current(false);
      // the stored acceptance stops counting on the server too (it stays as evidence); failing here keeps the box unticked
      queue(() => legalAcceptApi.withdraw(orderId, shareId)).catch(() => { /* the button stays locked; a new tick stores again */ });
      return;
    }
    setChecked(true);
    report.current(false); // not before the server stored it
    setBusy(true);
    try {
      await queue(() => legalAcceptApi.accept(orderId, shareId));
      if (mine !== seq.current) return; // unticked meanwhile
      report.current(true);
    } catch {
      if (mine !== seq.current) return;
      setChecked(false);
      report.current(false);
      setError(t(LEGAL_ACCEPT_SAVE_ERROR));
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  };

  return (
    <div className="space-y-1 rounded-xl bg-surface-container p-3" data-testid="legal-accept">
      <div className="flex items-start gap-3">
        <input id={id} type="checkbox" checked={checked} onChange={(e) => void toggle(e.target.checked)} aria-busy={busy || undefined}
          aria-describedby={`${id}-hint`} data-testid="legal-accept-box"
          className="mt-0.5 h-6 w-6 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" />
        <label htmlFor={id} className="min-h-11 text-sm text-on-surface">{t(docs.text)}</label>
      </div>
      <p id={`${id}-hint`} className="pl-9 text-xs text-on-surface-variant">
        <Link href={orderContractPath(orderId)} target="_blank" className="inline-flex min-h-11 items-center font-semibold text-primary underline"
          data-testid="legal-accept-link">{t(docs.link)}</Link>
        {shareId ? ` ${t(LEGAL_ACCEPT_SHARE_TEXT)}` : ''}
      </p>
      {busy && <p className="pl-9 text-xs text-on-surface-variant" role="status">{t(LEGAL_ACCEPT_SAVING)}</p>}
      {error && <p className="pl-9 text-xs text-error" role="alert">{error}</p>}
      {!checked && !busy && !error && <p className="sr-only">{t(docs.required)}</p>}
    </div>
  );
}

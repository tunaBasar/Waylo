'use client';

import { useEffect, useRef, useState, type ComponentType } from 'react';
import { useT } from '@/lib/i18n-context';

export const LAZY_FAILED_TEXT = 'Açılamadı, tekrar deneyin';

/**
 * HIZ: a block that is not needed for the first paint comes in its own chunk (import() splits it like next/dynamic). While it
 * loads a calm "Yükleniyor..." of the given height keeps the page still; a failed chunk (weak network) shows
 * "Açılamadı, tekrar deneyin" with a button that loads it again (webpack drops a failed chunk, so the retry really fetches).
 * The block itself keeps its own focus rules: it mounts as before, only later. After "Tekrar dene" the pressed button is gone, so the
 * focus waits on the loading line and then moves onto the loaded block (it would fall to the page body otherwise).
 */
export function lazyBlock<P extends object>(load: () => Promise<ComponentType<P>>, minHeight = 44): ComponentType<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  function Lazy(props: P) {
    const { t } = useT();
    const [C, setC] = useState<ComponentType<P> | null>(() => loaded);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [retried, setRetried] = useState(false);
    const spot = useRef<HTMLElement | null>(null);
    useEffect(() => { if (retried) spot.current?.focus(); }, [C, failed, attempt, retried]);
    useEffect(() => {
      if (C) return;
      let alive = true;
      (pending ??= load()).then(c => { loaded = c; if (alive) setC(() => c); })
        .catch(() => { pending = null; if (alive) setFailed(true); });
      return () => { alive = false; };
    }, [C, attempt]);
    if (C && retried) return <div ref={el => { spot.current = el; }} tabIndex={-1} className="outline-none"><C {...props} /></div>;
    if (C) return <C {...props} />;
    if (failed) {
      return (
        <div ref={el => { spot.current = el; }} tabIndex={-1} role="alert" style={{ minHeight }} className="flex flex-wrap items-center gap-2 text-sm text-on-surface-variant">
          {t(LAZY_FAILED_TEXT)}
          <button type="button" onClick={() => { setRetried(true); setFailed(false); setAttempt(a => a + 1); }}
            className="min-h-11 rounded-xl border border-outline px-4 text-sm font-semibold text-on-surface hover:bg-surface-container">
            {t('Tekrar dene')}
          </button>
        </div>
      );
    }
    return <p ref={el => { spot.current = el; }} tabIndex={-1} role="status" style={{ minHeight }} className="outline-none text-sm text-on-surface-variant">{t('Yükleniyor...')}</p>;
  }
  return Lazy;
}

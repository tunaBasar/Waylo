'use client';

import { useId, useState } from 'react';
import { useT } from '@/lib/i18n-context';
import { TERM_TEXT, type TermKey } from '@/lib/terms';

/**
 * i3 (01.01.2027): a small "?" after a word that opens a short explanation under it. A real button, so tap, click,
 * Enter and Space all work, and the screen reader hears "Bu ne demek: PNR" and whether it is open.
 */
export function TermHelp({ term, showWord = false }: { term: TermKey; showWord?: boolean }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="inline print:hidden">
      <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(o => !o)} data-testid="term-help"
        aria-label={t('Bu ne demek: {term}', { term: t(term) })}
        className="ml-1 inline-flex h-6 min-w-6 items-center justify-center rounded-full border border-outline-variant align-middle text-xs font-bold text-primary hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
        {showWord ? <span className="px-2">{t(term)} ?</span> : '?'}
      </button>
      {open && <span id={id} role="note" className="mt-1 block rounded-md bg-surface-container px-2 py-1 text-sm font-normal text-on-surface">{t(TERM_TEXT[term])}</span>}
    </span>
  );
}

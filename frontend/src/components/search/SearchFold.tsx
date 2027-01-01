'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useT } from '@/lib/i18n-context';
import { cn } from '@/lib/utils';

/**
 * Phone search pages (D101/D103, hog 31.12): one field look for every search form and two folds below 1024 px so the
 * first result is on the first screen. The desktop (lg and up) always shows the open form and the open filter block.
 */

/** White field with a border, 44 px: the look DateField already has (calendar/DateField.tsx). */
export const SEARCH_FIELD =
  'w-full min-h-11 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface placeholder:text-outline outline-none transition-colors focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-60';
export const SEARCH_LABEL = 'mb-1 block text-xs font-bold text-on-surface-variant';
/** The one primary search button. */
export const SEARCH_BUTTON =
  'inline-flex w-full min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary shadow-sm transition-colors hover:bg-primary-hover active:scale-[0.98] disabled:opacity-60 outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

const FOCUSABLE = 'input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])';

/**
 * Search form fold. summary: the search in the address as one line ("İstanbul - Ankara · 06.01.2027 · 1 yolcu"), null
 * without a search (the form is open as before). Below lg a folded form shows a summary button with "Değiştir"; it
 * opens the same form and moves focus into its first field. fold() closes it again after a search and moves focus to
 * the result heading (resultHeadingId).
 */
export function useSearchFold(summary: string | null, resultHeadingId: string, formId: string) {
  const [open, setOpen] = useState(false);
  const wantFocus = useRef(false);
  useEffect(() => {
    if (open && wantFocus.current) {
      wantFocus.current = false;
      document.getElementById(formId)?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    }
  }, [open, formId]);
  const expand = useCallback(() => { wantFocus.current = true; setOpen(true); }, []);
  const fold = useCallback(() => {
    setOpen(false);
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023.98px)').matches) {
      requestAnimationFrame(() => {
        const h = document.getElementById(resultHeadingId);
        if (h) { if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1'); h.focus(); }
      });
    }
  }, [resultHeadingId]);
  const folded = summary !== null && !open;
  return { folded, open, expand, fold };
}

export function SearchSummaryButton({ summary, folded, onExpand, controls }:
  { summary: string | null; folded: boolean; onExpand: () => void; controls: string }) {
  const { t } = useT();
  if (summary === null) return null;
  return (
    <button type="button" onClick={onExpand} aria-expanded={!folded} aria-controls={controls}
      className={cn('flex w-full min-h-11 items-center gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-2 text-left shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-primary lg:hidden',
        !folded && 'hidden')}>
      <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-on-surface-variant">search</span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-on-surface">{summary}</span>
      <span className="shrink-0 text-sm font-semibold text-primary">{t('Değiştir')}</span>
    </button>
  );
}

/** Below lg: sort and filters behind one button with the number of active filters; lg and up: always open. */
export function FilterFold({ activeCount, children, className }: { activeCount: number; children: ReactNode; className?: string }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls={id}
        className="flex min-h-11 max-w-full items-center gap-2 rounded-full border border-outline-variant bg-surface-container-lowest px-4 text-sm font-semibold text-on-surface shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-primary lg:hidden">
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">tune</span>
        {t('Sırala ve filtrele')}
        {activeCount > 0 && (
          <span className="min-w-5 rounded-full bg-primary px-1.5 text-center text-xs font-bold leading-5 text-on-primary"
            aria-label={t('{count} filtre etkin', { count: activeCount })}>{activeCount}</span>
        )}
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{open ? 'expand_less' : 'expand_more'}</span>
      </button>
      <div id={id} className={cn(open ? 'mt-3' : 'hidden', 'lg:mt-0 lg:block')}>{children}</div>
    </div>
  );
}

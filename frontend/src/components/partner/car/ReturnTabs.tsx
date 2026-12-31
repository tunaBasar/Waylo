'use client';

import { useRef } from 'react';
import { RETURN_TABS, type ReturnPhase } from '@/lib/car-return';

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/** DECISIONS-3112 1.7: the four tabs of /partner/car/rentals with their counts; arrow keys move between tabs. */
export function ReturnTabs({ tab, counts, onChange, panelId }: {
  tab: ReturnPhase;
  counts: Partial<Record<ReturnPhase, number>>;
  onChange: (t: ReturnPhase) => void;
  panelId: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, idx: number) => {
    const next = e.key === 'ArrowRight' ? (idx + 1) % RETURN_TABS.length
      : e.key === 'ArrowLeft' ? (idx - 1 + RETURN_TABS.length) % RETURN_TABS.length : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(RETURN_TABS[next].phase);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label="Kiralama durumu" className="flex gap-1 overflow-x-auto rounded-photo bg-surface-container-lowest p-1 shadow-sm">
      {RETURN_TABS.map((t, idx) => {
        const on = t.phase === tab;
        const n = counts[t.phase] ?? 0;
        return (
          <button key={t.phase} ref={el => { refs.current[idx] = el; }} type="button" role="tab" id={`rental-tab-${t.phase}`}
            aria-selected={on} aria-controls={panelId} tabIndex={on ? 0 : -1} onClick={() => onChange(t.phase)}
            onKeyDown={e => onKey(e, idx)}
            className={`min-h-11 shrink-0 rounded-2xl px-3 text-sm font-semibold transition-colors ${FOCUS} ${on
              ? 'bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed'
              : 'text-on-surface-variant hover:bg-surface-container-low active:bg-surface-container'}`}>
            {t.label} <span className="num">({n})</span>
          </button>
        );
      })}
    </div>
  );
}

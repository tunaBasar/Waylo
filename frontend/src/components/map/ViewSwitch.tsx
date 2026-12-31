'use client';

import { useT } from '@/lib/i18n-context';

export type ResultsView = 'list' | 'map';

const OPTIONS: { value: ResultsView; label: string; icon: string }[] = [
  { value: 'list', label: 'Liste', icon: 'view_list' },
  { value: 'map', label: 'Harita', icon: 'map' },
];

/** Segmented "Liste | Harita" switch above the hotel results (HOTEL-MAP-CONTRACT 4). */
export function ViewSwitch({ value, onChange, className = '' }: { value: ResultsView; onChange: (v: ResultsView) => void; className?: string }) {
  const { t } = useT();
  return (
    <div role="group" aria-label={t('Sonuç görünümü')} className={`inline-flex rounded-full bg-surface-container p-0.5 ${className}`} data-testid="results-view-switch">
      {OPTIONS.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" aria-pressed={on} onClick={() => onChange(o.value)} data-testid={`results-view-${o.value}`}
            className={`inline-flex min-h-11 min-w-24 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none ${
              on ? 'bg-primary text-on-primary hover:bg-primary-hover' : 'text-on-surface hover:bg-surface-container-high'}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{o.icon}</span>
            {t(o.label)}
          </button>
        );
      })}
    </div>
  );
}

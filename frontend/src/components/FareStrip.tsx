'use client';

import { fareChips } from '@/lib/flight-fares';
import type { FareDay } from '@/lib/flight-fares';
import { useT } from '@/lib/i18n-context';

/** 7-day low-fare strip. The caller hides it on error; skeleton chips while `days` is null. */
export function FareStrip({ days, selected, onSelect, emptyText, feePerPax = 0 }: { days: FareDay[] | null; selected: string; onSelect: (date: string) => void; emptyText?: string; /** 7.7: service fee per passenger */ feePerPax?: number }) {
  const { t, locale } = useT();
  const chips = days ? fareChips(days, selected, emptyText, feePerPax, t, locale) : null;
  return (
    <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t('Tarihe göre en düşük fiyatlar')}>
      {chips
        ? chips.map(c => (
          <button key={c.date} type="button" onClick={() => onSelect(c.date)} aria-label={c.label} aria-current={c.selected ? 'date' : undefined}
            className={`flex min-h-[44px] min-w-[88px] shrink-0 flex-col items-center justify-center rounded-lg border px-3 py-2 text-xs ${c.selected ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface'}`}>
            <span className={c.selected ? '' : 'text-on-surface-variant'}>{c.title}</span>
            <span className={`num-strong text-sm ${!c.hasPrice && !c.selected ? 'text-on-surface-variant' : ''}`}>{c.priceText}</span>
            {c.cheapest && <span className={`text-[10px] font-medium ${c.selected ? '' : 'text-primary'}`}>{t('En ucuz')}</span>}
          </button>
        ))
        : Array.from({ length: 7 }, (_, i) => <div key={i} aria-hidden="true" className="h-16 min-w-[88px] shrink-0 animate-pulse rounded-lg bg-surface-container" />)}
    </div>
  );
}
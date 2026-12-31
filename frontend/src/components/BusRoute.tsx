'use client';

// "Güzergah" toggle of a bus result (SEARCH-DISCOVERY-CONTRACT.md section 27).
import { useId, useState } from 'react';
import { routeRows, showRouteToggle, type BusStop } from '@/lib/bus-route';
import { formatClock } from '@/lib/bus';
import { useT } from '@/lib/i18n-context';

export function BusRoute({ stops, fromSeq, toSeq }: { stops: BusStop[] | null | undefined; fromSeq: number; toSeq: number }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!stops || !showRouteToggle(stops)) return null;
  return (
    <div className="w-full">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}
        className="inline-flex min-h-9 items-center gap-1 rounded-lg px-1 text-sm font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
        <span aria-hidden className="material-symbols-outlined text-base leading-none">{open ? 'expand_less' : 'expand_more'}</span>
        {t('Güzergah')}
      </button>
      {open && (
        <ol id={id} className="mt-2 space-y-1 border-l-2 border-outline-variant pl-3" data-testid="bus-route">
          {routeRows(stops, fromSeq, toSeq).map(r => (
            <li key={r.seq} className={`flex flex-wrap items-baseline gap-x-2 text-sm ${r.muted ? 'text-on-surface-variant opacity-70' : 'text-on-surface'}`}>
              <span className="num w-12 tabular-nums">{formatClock(r.time)}</span>
              <span className={r.mark ? 'font-semibold' : undefined}>{r.city}</span>
              <span className="text-xs text-on-surface-variant">{r.terminalName}</span>
              {r.mark && <span className="rounded-full bg-primary px-2 text-xs font-medium text-on-primary">{t(r.mark)}</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

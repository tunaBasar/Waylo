'use client';

import { useRef } from 'react';
import { useT } from '@/lib/i18n-context';
import type { TFn } from '@/lib/i18n';
import {
  WEEKDAYS_TR, MONTH_NAMES_TR, monthCells, monthTitle, moveDay, parseIso, rangeBand, ymKey, type YearMonth,
} from './calendar-utils';

export interface DayInfo {
  /** Small mono chip under the day number, e.g. "₺3.680". */
  price?: string;
  /** Cheap-night marker (Ege dot). */
  dot?: boolean;
  /** Not bookable: struck through (not colour alone). */
  struck?: boolean;
  /** Cannot be clicked. */
  disabled?: boolean;
  /** Screen reader label, defaults to "1 Aralık 2026". */
  ariaLabel?: string;
}

export interface MonthGridProps {
  ym: YearMonth;
  /** Days outside [min, max] are not drawn. */
  min?: string | null;
  max?: string | null;
  /** Range band (hotel picker) or a single selected day (start only). */
  start?: string | null;
  end?: string | null;
  dayInfo?: (iso: string) => DayInfo;
  onSelect: (iso: string) => void;
  /** A keyboard move left this month's grid and no day with that date is on screen. */
  onNeedDay?: (iso: string) => void;
  onEscape?: () => void;
  /** data-testid of every day button. */
  dayTestId?: string;
  /** Hide the month title (the picker draws its own header). */
  hideTitle?: boolean;
  className?: string;
}

const defaultLabel = (iso: string, t: TFn) => {
  const p = parseIso(iso);
  return p ? `${p[2]} ${t(MONTH_NAMES_TR[p[1] - 1])} ${p[0]}` : iso;
};

/**
 * One month, Monday first. Keyboard: arrows move, Home/End week edges, PageUp/PageDown change month, Enter or Space
 * selects (native button), Escape calls onEscape. Disabled days are skipped by the arrows.
 */
export function MonthGrid({ ym, min, max, start, end, dayInfo, onSelect, onNeedDay, onEscape, dayTestId, hideTitle, className }: MonthGridProps) {
  const root = useRef<HTMLDivElement>(null);
  const { t } = useT();
  const cells = monthCells(ym, min, max);
  // Roving tabindex: the start day, else the first enabled day of this month.
  const firstEnabled = cells.find((c): c is string => !!c && !dayInfo?.(c).disabled) ?? null;
  const tabDay = start && cells.includes(start) && !dayInfo?.(start).disabled ? start : firstEnabled;

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, iso: string) {
    if (event.key === 'Escape') { onEscape?.(); return; }
    let target: string | null = moveDay(iso, event.key);
    if (!target) return;
    event.preventDefault();
    const doc = root.current?.ownerDocument;
    for (let i = 0; i < 70 && target; i++) {
      if ((min && target < min) || (max && target > max)) return;
      const el = doc?.querySelector<HTMLButtonElement>(`[data-cal-day="${target}"]`);
      if (el && !el.disabled) { el.focus(); return; }
      if (!el) { onNeedDay?.(target); return; }
      // disabled day: keep moving the same way
      target = moveDay(target, event.key === 'PageUp' || event.key === 'PageDown' ? 'ArrowLeft' : event.key);
    }
  }

  return (
    <div ref={root} className={className} data-cal-month={ymKey(ym)}>
      {!hideTitle && <p className="mb-2 text-center font-display text-lg text-on-surface">{monthTitle(ym, t)}</p>}
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {WEEKDAYS_TR.map(w => <span key={w} className="py-1 text-xs font-bold text-on-surface-variant" aria-hidden="true">{t(w)}</span>)}
        {cells.map((iso, i) => {
          if (!iso) return <span key={`b${i}`} aria-hidden="true" />;
          const info = dayInfo?.(iso) ?? {};
          const band = rangeBand(iso, start, end);
          const edge = band === 'start' || band === 'end';
          const selected = band !== null;
          const day = parseIso(iso)?.[2] ?? 0;
          return (
            <button key={iso} type="button" disabled={info.disabled} data-cal-day={iso} data-testid={dayTestId}
              tabIndex={iso === tabDay ? 0 : -1}
              aria-label={info.ariaLabel ?? defaultLabel(iso, t)} aria-pressed={selected}
              onClick={() => onSelect(iso)} onKeyDown={e => onKeyDown(e, iso)}
              className={`relative flex min-h-12 flex-col items-center justify-center px-0.5 text-sm leading-tight disabled:cursor-not-allowed ${
                edge ? 'rounded-lg bg-primary text-on-primary'
                  : band === 'middle' ? 'bg-primary-container text-on-primary-container'
                    : info.struck || info.disabled ? 'rounded-lg text-on-surface-variant opacity-60'
                      : 'rounded-lg text-on-surface hover:bg-surface-container'
              }`}>
              <span className={`font-bold ${info.struck ? 'line-through' : ''}`}>{day}</span>
              {info.price && !info.struck && <span className="num text-[10px] leading-none">{info.price}</span>}
              {info.dot && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-tertiary" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

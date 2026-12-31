'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { MonthGrid, type DayInfo } from './MonthGrid';
import { useT } from '@/lib/i18n-context';
import {
  addMonths, cheapestDates, compareYm, monthCells, monthTitle, ymKey, ymOf, type YearMonth,
} from './calendar-utils';

export interface DateRangePickerProps {
  /** Bookable window (inclusive). Days outside are not drawn, months outside cannot be paged to. */
  min: string;
  max: string;
  checkIn: string | null;
  checkOut: string | null;
  onDayClick: (iso: string) => void;
  /** Look of one day. `price` is the text of the chip. */
  dayInfo: (iso: string) => DayInfo;
  /** Nightly price per day for the cheap-night marker (available nights only). */
  prices?: Record<string, number>;
  dayTestId?: string;
  /** Legend under the months (default true). */
  legend?: boolean;
  className?: string;
}

const navButton = 'flex h-11 w-11 items-center justify-center rounded-full bg-surface-container text-on-surface hover:bg-surface-container-high disabled:opacity-35';

/**
 * Hotel range picker: two months side by side from md up, one month with prev/next on phones. The range band runs
 * between check-in and check-out, both ends in primary. It owns no API calls and no selection rules: the parent decides
 * what a click means (lib/plan.ts clickDay).
 */
export function DateRangePicker({ min, max, checkIn, checkOut, onDayClick, dayInfo, prices, dayTestId, legend = true, className }: DateRangePickerProps) {
  const { t } = useT();
  const minYm = ymOf(min) ?? { year: 1970, month: 1 };
  const maxYm = ymOf(max) ?? minYm;
  const [month, setMonth] = useState<YearMonth>(() => ymOf(checkIn ?? min) ?? minYm);
  const pendingFocus = useRef<string | null>(null);
  const second = addMonths(month, 1);
  const hasSecond = compareYm(second, maxYm) <= 0;

  const canPrev = compareYm(month, minYm) > 0;
  const canNext = compareYm(month, maxYm) < 0;
  const go = (n: number) => setMonth(m => {
    const next = addMonths(m, n);
    return compareYm(next, minYm) < 0 || compareYm(next, maxYm) > 0 ? m : next;
  });

  // Keyboard move into a month that is not drawn: page there, then focus the day.
  function needDay(iso: string) {
    const ym = ymOf(iso);
    if (!ym) return;
    pendingFocus.current = iso;
    setMonth(ym);
  }
  // A stay restored from the plan (or changed from outside) that is off screen is brought into view.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const ym = checkIn ? ymOf(checkIn) : null;
    if (!ym) return;
    setMonth(m => (compareYm(ym, m) < 0 || compareYm(ym, addMonths(m, 1)) > 0 ? ym : m));
  }, [checkIn]);
  /* eslint-enable react-hooks/set-state-in-effect */
  useEffect(() => {
    const iso = pendingFocus.current;
    if (!iso) return;
    pendingFocus.current = null;
    document.querySelector<HTMLButtonElement>(`[data-cal-day="${iso}"]:not(:disabled)`)?.focus();
  }, [month]);

  const visibleDates = useMemo(() => [
    ...monthCells(month, min, max),
    ...(hasSecond ? monthCells(second, min, max) : []),
  ].filter((c): c is string => !!c), [month, second, hasSecond, min, max]);
  const cheap = useMemo(() => cheapestDates(prices ?? {}, visibleDates), [prices, visibleDates]);
  const info = (iso: string): DayInfo => ({ ...dayInfo(iso), dot: cheap.has(iso) });

  const grid = (ym: YearMonth, extra: string) => (
    <MonthGrid key={ymKey(ym)} ym={ym} min={min} max={max} start={checkIn} end={checkOut} dayInfo={info}
      onSelect={onDayClick} onNeedDay={needDay} dayTestId={dayTestId} hideTitle className={extra} />
  );

  return (
    <div className={className}>
      <div className="grid gap-x-10 gap-y-4 md:grid-cols-2">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => go(-1)} disabled={!canPrev} aria-label={t('Önceki ay')} className={navButton}>
              <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
            </button>
            <p className="font-display text-lg text-on-surface" aria-live="polite">{monthTitle(month, t)}</p>
            {/* phones show one month, so the next button lives here; from md up it sits above the second month */}
            <button type="button" onClick={() => go(1)} disabled={!canNext} aria-label={t('Sonraki ay')} className={`${navButton} md:invisible`}>
              <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
            </button>
          </div>
          {grid(month, '')}
        </div>
        {hasSecond && (
          <div className="hidden md:block">
            <div className="mb-2 flex items-center justify-between">
              <span className="h-11 w-11" aria-hidden="true" />
              <p className="font-display text-lg text-on-surface">{monthTitle(second, t)}</p>
              <button type="button" onClick={() => go(1)} disabled={compareYm(second, maxYm) >= 0} aria-label={t('Sonraki ay')} className={navButton}>
                <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
              </button>
            </div>
            {grid(second, '')}
          </div>
        )}
      </div>
      {legend && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-outline-variant pt-3 text-xs text-on-surface-variant">
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-primary" aria-hidden="true" />{t('Giriş ve çıkış')}</span>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-tertiary" aria-hidden="true" />{t('Ortalamadan uygun gece')}</span>
          <span className="flex items-center gap-1.5"><span className="line-through">12</span>{t('Dolu')}</span>
          <span>{t('Gecelik fiyat')}</span>
        </div>
      )}
    </div>
  );
}

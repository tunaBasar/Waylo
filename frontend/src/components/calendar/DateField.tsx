'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { MonthGrid } from './MonthGrid';
import { addMonths, clampIso, compareYm, formatDmy, MONTH_NAMES_TR, ymOf, type YearMonth } from './calendar-utils';

export interface DateFieldProps {
  /** yyyy-MM-dd or empty. The wire format never changes, only what the person sees (dd.MM.yyyy). */
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  label?: string;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  /** Accessible name when there is no visible label. */
  ariaLabel?: string;
  className?: string;
}

/** A single date: a button that looks like a field with the calendar icon, opening one MonthGrid in a popover. */
export function DateField({ value, onChange, min, max, label, ariaLabel, id, placeholder = 'gg.aa.yyyy', disabled, required, className }: DateFieldProps) {
  const auto = useId();
  const fieldId = id ?? auto;
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState<YearMonth>(() => ymOf(value || min || '') ?? ymOf(new Date().toISOString().slice(0, 10)) ?? { year: 2026, month: 1 });
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const minYm = min ? ymOf(min) : null;
  const maxYm = max ? ymOf(max) : null;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Focus the selected (or first) day when the popover opens.
  useEffect(() => {
    if (!open) return;
    const target = wrap.current?.querySelector<HTMLButtonElement>('[data-cal-day][tabindex="0"]');
    target?.focus();
  }, [open]);

  function toggle() {
    if (disabled) return;
    if (!open) {
      const ym = ymOf(value);
      if (ym) setMonth(ym);
    }
    setOpen(o => !o);
  }

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  const go = (n: number) => setMonth(m => {
    const next = addMonths(m, n);
    return (minYm && compareYm(next, minYm) < 0) || (maxYm && compareYm(next, maxYm) > 0) ? m : next;
  });
  const jump = (next: YearMonth) => setMonth(
    minYm && compareYm(next, minYm) < 0 ? minYm : maxYm && compareYm(next, maxYm) > 0 ? maxYm : next,
  );
  // Years to pick from: the bounds, else a wide window so birth dates and far expiry dates are reachable.
  const thisYear = new Date().getFullYear();
  const firstYear = Math.min(minYm?.year ?? thisYear - 100, month.year);
  const lastYear = Math.max(maxYm?.year ?? thisYear + 20, month.year);
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => firstYear + i);
  const pick = 'min-h-11 rounded-lg bg-surface-container px-2 text-sm font-bold text-on-surface';

  return (
    <div ref={wrap} className={`relative ${className ?? ''}`}
      onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); close(); } }}>
      {label && <label htmlFor={fieldId} className="mb-1 block text-xs font-bold text-on-surface-variant">{label}{required && <span aria-hidden="true"> *</span>}</label>}
      <button ref={button} id={fieldId} type="button" disabled={disabled} onClick={toggle}
        aria-label={label ? undefined : ariaLabel}
        aria-haspopup="dialog" aria-expanded={open}
        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border bg-surface-container-lowest px-3 py-2 text-left text-sm disabled:opacity-50 ${open ? 'border-primary' : 'border-outline-variant'}`}>
        <span className={value ? 'num text-on-surface' : 'text-on-surface-variant'}>{value ? formatDmy(value) : placeholder}</span>
        <span className="material-symbols-outlined text-[20px] text-on-surface-variant" aria-hidden="true">calendar_month</span>
      </button>
      {open && (
        <div role="dialog" aria-label={label ?? ariaLabel ?? 'Tarih seç'}
          className="absolute left-0 z-50 mt-2 w-[19rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-outline-variant bg-surface-container-lowest p-3 shadow-lg"
          // inside a <label> (form Field) a click on the panel must not re-activate the field button
          onClick={e => e.preventDefault()}>
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => go(-1)} disabled={!!minYm && compareYm(month, minYm) <= 0} aria-label="Önceki ay"
              className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface-container disabled:opacity-35">
              <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
            </button>
            <div className="flex items-center gap-1">
              <select aria-label="Ay" value={month.month} onChange={e => jump({ year: month.year, month: Number(e.target.value) })} className={pick}>
                {MONTH_NAMES_TR.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
              </select>
              <select aria-label="Yıl" value={month.year} onChange={e => jump({ year: Number(e.target.value), month: month.month })} className={`${pick} num`}>
                {years.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <button type="button" onClick={() => go(1)} disabled={!!maxYm && compareYm(month, maxYm) >= 0} aria-label="Sonraki ay"
              className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface-container disabled:opacity-35">
              <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
            </button>
          </div>
          <MonthGrid ym={month} min={min} max={max} start={value || null} hideTitle onEscape={close}
            onNeedDay={iso => { const ym = ymOf(clampIso(iso, min, max)); if (ym) setMonth(ym); }}
            onSelect={iso => { onChange(iso); close(); }} />
        </div>
      )}
    </div>
  );
}

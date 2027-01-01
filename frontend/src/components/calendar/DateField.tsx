'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { MonthGrid } from './MonthGrid';
import { bottomBarInset, placePopover } from './popover-place';
import { useT } from '@/lib/i18n-context';
import { BIRTH_OPEN_YEARS_BACK, birthSeparator, birthTextToIso, birthTypedError, dotBirthText, isoToBirthText } from '@/lib/birth-typing';
import {
  addMonths, clampIso, compareYm, dateFieldName, formatDmy, kindBounds, MONTH_NAMES_TR, openMonth, yearWindow, ymOf, type DateKind, type YearMonth,
  shiftYears,
} from './calendar-utils';

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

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
  /** What the date is for: sets the default bounds and the year list (travel, birth, past, expiry, filter). */
  kind?: DateKind;
  /** The value is wrong: the button is marked data-invalid (a button cannot carry aria-invalid) and described by errorId. */
  invalid?: boolean;
  errorId?: string;
}

/** A single date: a button that looks like a field with the calendar icon, opening one MonthGrid in a popover. */
export function DateField({ value, onChange, min: minProp, max: maxProp, kind, invalid, errorId, label, ariaLabel, id, placeholder = 'gg.aa.yyyy', disabled, required, className }: DateFieldProps) {
  const auto = useId();
  const { t } = useT();
  const today = localToday();
  const { min, max } = kindBounds(kind, today, minProp, maxProp);
  const fieldId = id ?? auto;
  // i3: a birth date is typed ("gg.aa.yyyy"); the calendar stays as a second way and opens about 40 years back
  const birth = kind === 'birth';
  // i7-3: the typed birth date follows the page's pattern ("12.03.1985", English "12/03/1985")
  const sep = birthSeparator(t);
  const anchor = birth && !value ? shiftYears(today, -BIRTH_OPEN_YEARS_BACK) : value;
  const [typed, setTyped] = useState(() => isoToBirthText(value, sep));
  // hog 01.01: a wrong typed date says so under the field as soon as the field is left
  const [typedLeft, setTypedLeft] = useState(false);
  // a new value from outside (reset, saved traveller) replaces the text; what is being typed stays (adjusting state in render)
  const [seenValue, setSeenValue] = useState(value);
  if (seenValue !== value) {
    setSeenValue(value);
    if (birth && (birthTextToIso(typed) ?? '') !== (value ?? '')) setTyped(isoToBirthText(value, sep));
  }
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState<YearMonth>(() => openMonth(anchor, today, min, max) ?? { year: 2026, month: 1 });
  const wrap = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // where the open panel sits (relative to the field), measured before paint so it never leaves the window
  const [place, setPlace] = useState<{ left: number; top: number; inset: number } | null>(null);
  const minYm = min ? ymOf(min) : null;
  const maxYm = max ? ymOf(max) : null;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Focus the selected (or first) day when the popover opens.
  const placed = place !== null;
  useEffect(() => {
    if (!open || !placed) return;
    const target = wrap.current?.querySelector<HTMLButtonElement>('[data-cal-day][tabindex="0"]');
    target?.focus({ preventScroll: true });
  }, [open, placed]); // once per opening, when the panel is placed (visible)

  // Keep the panel inside the window: shift it sideways, open it upwards when there is more room there, and when it
  // still does not fit (zoom 200, landscape) scroll it into view above the bottom bar.
  useLayoutEffect(() => {
    if (!open) return; // a stale place of the last opening is measured again before the first paint
    const measure = () => {
      const w = wrap.current, p = panel.current;
      if (!w || !p) return;
      const view = { width: document.documentElement.clientWidth, height: window.innerHeight };
      const inset = bottomBarInset(document, view.height);
      const r = w.getBoundingClientRect();
      const pos = placePopover({ left: r.left, top: r.top, width: r.width, height: r.height }, { width: p.offsetWidth, height: p.offsetHeight }, view, inset);
      setPlace({ left: pos.left, top: pos.top, inset });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open]);
  useEffect(() => {
    if (place) panel.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [place]);

  // Keyboard move into a month that is not drawn: page there, then focus the day.
  useEffect(() => {
    const iso = pendingFocus.current;
    if (!iso) return;
    pendingFocus.current = null;
    wrap.current?.querySelector<HTMLButtonElement>(`[data-cal-day="${iso}"]:not(:disabled)`)?.focus();
  }, [month]);

  // Tab stays inside the open calendar.
  function trapTab(e: React.KeyboardEvent) {
    if (e.key !== 'Tab' || !open) return;
    const items = Array.from(wrap.current?.querySelectorAll<HTMLElement>('[role="dialog"] button:not(:disabled), [role="dialog"] select') ?? [])
      .filter(el => el.tabIndex >= 0);
    if (items.length === 0) return;
    const first = items[0], last = items[items.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey && active === button.current) { e.preventDefault(); last.focus(); return; }
    if (!active || active === button.current) return;
    // Independent of the roving tabIndex: a focused day may be tabIndex -1 and not in `items`, so go by DOM order.
    const after = (a: HTMLElement, b: HTMLElement) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const target = e.shiftKey
      ? [...items].reverse().find(el => el !== active && after(el, active)) ?? last
      : items.find(el => el !== active && after(active, el)) ?? first;
    e.preventDefault();
    target.focus();
  }

  function toggle() {
    if (disabled) return;
    if (!open) {
      const ym = openMonth(anchor, today, min, max);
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
  // Years to pick from: only years that can be chosen, plus the year of the current value.
  const years = yearWindow(min, max, today, value, month.year);
  const name = label ?? ariaLabel;
  const pick = 'min-h-11 rounded-lg bg-surface-container px-2 text-sm font-bold text-on-surface';

  return (
    <div ref={wrap} className={`relative ${className ?? ''}`}
      onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); close(); } else trapTab(e); }}>
      {label && <label htmlFor={fieldId} className="mb-1 block text-xs font-bold text-on-surface-variant">{label}{required && <span aria-hidden="true"> *</span>}</label>}
      {birth ? (
        <div className="flex gap-2">
          <input id={fieldId} type="text" inputMode="numeric" autoComplete="bday" placeholder={t(placeholder)} value={typed} disabled={disabled}
            aria-required={required || undefined} aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined} data-invalid={invalid ? 'true' : undefined}
            maxLength={10} data-testid="birth-typed" onBlur={() => setTypedLeft(true)}
            onChange={e => {
              const next = dotBirthText(e.target.value, sep);
              setTyped(next);
              const iso = birthTextToIso(next);
              if (iso && (!min || iso >= min) && (!max || iso <= max)) onChange(iso);
              else if (!next) onChange('');
            }}
            className="num min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface" />
          <button ref={button} type="button" disabled={disabled} onClick={toggle} aria-label={name ? t('{name}: takvimden seçin', { name }) : t('Takvimden seçin')}
            aria-haspopup="dialog" aria-expanded={open}
            className={`flex min-h-11 min-w-11 items-center justify-center rounded-lg border bg-surface-container-lowest disabled:opacity-50 ${open ? 'border-primary' : 'border-outline-variant'}`}>
            <span className="material-symbols-outlined text-[20px] text-on-surface-variant" aria-hidden="true">calendar_month</span>
          </button>
        </div>
      ) : null}
      {birth && typedLeft && (() => {
        const iso = birthTextToIso(typed);
        const err = birthTypedError(typed) ?? (iso && ((min && iso < min) || (max && iso > max)) ? 'Doğum tarihi geçersiz.' : null);
        return err ? <p id={`${fieldId}-typed-err`} role="alert" className="mt-1 text-xs text-error" data-testid="birth-typed-error">{t(err)}</p> : null;
      })()}
      {birth ? null : (
      <button ref={button} id={fieldId} type="button" disabled={disabled} onClick={toggle}
          aria-label={name ? dateFieldName(name, value, t, value ? formatDmy(value, t) : t(placeholder)) : undefined}
          aria-haspopup="dialog" aria-expanded={open}
          data-invalid={invalid ? 'true' : undefined} aria-describedby={invalid ? errorId : undefined}
          className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border bg-surface-container-lowest px-3 py-2 text-left text-sm disabled:opacity-50 ${open ? 'border-primary' : 'border-outline-variant'}`}>
          <span className={value ? 'num text-on-surface' : 'text-on-surface-variant'}>{value ? formatDmy(value, t) : t(placeholder)}</span>
          <span className="material-symbols-outlined text-[20px] text-on-surface-variant" aria-hidden="true">calendar_month</span>
        </button>
      )}
      {open && (
        <div ref={panel} role="dialog" aria-label={label ?? ariaLabel ?? t('Tarih seç')}
          className="absolute z-50 w-[19rem] max-w-[calc(100vw-1rem)] rounded-2xl border border-outline-variant bg-surface-container-lowest p-3 shadow-lg"
          style={place ? { left: place.left, top: place.top, scrollMarginBottom: place.inset + 8, scrollMarginTop: 8 } : { left: 0, top: '100%', visibility: 'hidden' }}
          // inside a <label> (form Field) a click on the panel must not re-activate the field button
          onClick={e => e.preventDefault()}>
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => go(-1)} disabled={!!minYm && compareYm(month, minYm) <= 0} aria-label={t('Önceki ay')}
              className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface-container disabled:opacity-35">
              <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
            </button>
            <div className="flex items-center gap-1">
              <select aria-label={t('Ay')} value={month.month} onChange={e => jump({ year: month.year, month: Number(e.target.value) })} className={pick}>
                {MONTH_NAMES_TR.map((n, i) => <option key={n} value={i + 1}>{t(n)}</option>)}
              </select>
              <select aria-label={t('Yıl')} value={month.year} onChange={e => jump({ year: Number(e.target.value), month: month.month })} className={`${pick} num`}>
                {years.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <button type="button" onClick={() => go(1)} disabled={!!maxYm && compareYm(month, maxYm) >= 0} aria-label={t('Sonraki ay')}
              className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface-container disabled:opacity-35">
              <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
            </button>
          </div>
          <MonthGrid ym={month} min={min} max={max} start={value || null} hideTitle onEscape={close}
            onNeedDay={iso => { const c = clampIso(iso, min, max); const ym = ymOf(c); if (ym) { pendingFocus.current = c; setMonth(ym); } }}
            onSelect={iso => { onChange(iso); close(); }} />
        </div>
      )}
    </div>
  );
}

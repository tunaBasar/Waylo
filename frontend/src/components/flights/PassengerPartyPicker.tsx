'use client';

import { CHILD_FARE_HINT, showChildFareHint } from '@/lib/flight-child-fare';
import { useEffect, useId, useRef, useState } from 'react';
import { GroupLimitLink } from '@/components/group/GroupLimitLink';
import {
  ADULT_STEPPER_LABEL, CHILD_AGE_OPTIONS, CHILD_STEPPER_LABEL, INFANT_AGE_OPTIONS, INFANT_STEPPER_LABEL, MAX_PASSENGERS_TEXT, MAX_SEATED, partyLimits, partyText,
  seatedCount, setPartyAge, setPartyCount, type Party, type PassengerType,
} from '@/lib/flight-party';
import { useT } from '@/lib/i18n-context';

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface';
const STEP = `inline-flex h-10 w-10 items-center justify-center rounded-lg border border-outline-variant bg-surface-container text-lg font-semibold text-primary transition hover:bg-surface-container-high active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 ${FOCUS}`;

/**
 * "Yolcular" field of the flight search (FLIGHT-CHILDREN-CONTRACT 5): the summary "2 yetişkin, 1 çocuk, 1 bebek" on the
 * field, a panel with the Yetişkin / Çocuk / Bebek steppers and one age choice per child and per infant. Escape closes it.
 */
export function PassengerPartyPicker({ value, onChange }: { value: Party; onChange: (p: Party) => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const labelId = useId();
  const box = useRef<HTMLDivElement>(null);
  const lim = partyLimits(value);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, [open]);
  const stepper = (kind: PassengerType, rawLabel: string, n: number, [min, max]: [number, number]) => {
    const label = t(rawLabel);
    return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-on-surface">{label}</span>
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" className={STEP} aria-label={t('{label}, sayıyı azaltın', { label })} disabled={n <= min}
          onClick={() => onChange(setPartyCount(value, kind, n - 1))}><span aria-hidden="true">-</span></button>
        <output aria-live="polite" aria-label={`${label}: ${n}`} className="min-w-7 text-center font-mono text-sm tabular-nums text-on-surface">{n}</output>
        <button type="button" className={STEP} aria-label={t('{label}, sayıyı artırın', { label })} disabled={n >= max}
          onClick={() => onChange(setPartyCount(value, kind, n + 1))}><span aria-hidden="true">+</span></button>
      </div>
    </div>
    );
  };
  const age = (kind: 'CHILD' | 'INFANT', i: number, a: number | null, options: number[]) => {
    const label = kind === 'CHILD' ? t('{number}. çocuğun yaşı', { number: i + 1 }) : t('{number}. bebeğin yaşı', { number: i + 1 });
    return (
      <label key={`${kind}${i}`} className="flex items-center justify-between gap-3 pl-3">
        <span className="text-sm text-on-surface-variant">{label}</span>
        <select value={a ?? ''} onChange={e => { if (e.target.value !== '') onChange(setPartyAge(value, kind, i, Number(e.target.value))); }}
          className={`min-h-10 rounded-lg border border-outline-variant bg-surface-container px-3 text-sm text-on-surface ${FOCUS}`}>
          <option value="" disabled>{t('Seçin')}</option>
          {options.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      </label>
    );
  };
  return (
    <div ref={box} className="relative">
      <span id={labelId} className="mb-1 block text-xs font-bold text-on-surface-variant">{t('Yolcular')}</span>
      <button type="button" aria-labelledby={`${labelId} ${panelId}-sum`} aria-expanded={open} aria-controls={panelId} data-testid="party-field"
        onClick={() => setOpen(v => !v)}
        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-left text-sm text-on-surface hover:bg-surface-container-low ${FOCUS}`}>
        <span id={`${panelId}-sum`}>{partyText(value, t)}</span>
        <span aria-hidden="true" className="material-symbols-outlined text-base text-on-surface-variant">{open ? 'expand_less' : 'expand_more'}</span>
      </button>
      {open && (
        <div id={panelId} role="group" aria-labelledby={labelId}
          className="absolute left-0 z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] space-y-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-lg">
          {stepper('ADULT', ADULT_STEPPER_LABEL, value.adults, lim.adults)}
          {stepper('CHILD', CHILD_STEPPER_LABEL, value.childAges.length, lim.children)}
          {value.childAges.map((a, i) => age('CHILD', i, a, CHILD_AGE_OPTIONS))}
          {stepper('INFANT', INFANT_STEPPER_LABEL, value.infantAges.length, lim.infants)}
          {value.infantAges.map((a, i) => age('INFANT', i, a, INFANT_AGE_OPTIONS))}
          {showChildFareHint(value.childAges.length, value.infantAges.length) && <p className="text-xs text-on-surface-variant" data-testid="child-fare-hint">{t(CHILD_FARE_HINT)}</p>}
          {seatedCount(value) >= MAX_SEATED && <p className="text-xs text-on-surface-variant" data-testid="party-limit">{t(MAX_PASSENGERS_TEXT)} <GroupLimitLink /></p>}
          <div className="flex justify-end">
            <button type="button" onClick={() => setOpen(false)}
              className={`min-h-10 rounded-lg bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover ${FOCUS}`}>{t('Tamam')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

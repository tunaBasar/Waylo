'use client';

import {
  CHILD_AGES, INFANT_AGES, NEW_CHILD_AGE, NEW_INFANT_AGE, PLAN_CHILD_LABEL, PLAN_INFANT_LABEL, childAgeLabel, infantAgeLabel, resizeAges,
} from '@/lib/plan-party';
import { useT } from '@/lib/i18n-context';

const ring = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const stepper = `flex h-11 w-11 items-center justify-center rounded-xl border border-outline-variant bg-surface-container-lowest text-primary transition-colors hover:border-primary active:scale-95 disabled:opacity-40 ${ring}`;
const select = 'min-h-11 rounded-xl border border-outline-variant bg-surface-container-lowest px-3 text-sm text-on-surface';

/** Children (2-17) or lap infants (0-1) of the plan form: a count stepper and one age select per child (FLIGHT-CHILDREN-CONTRACT 1). */
/**
 * `part` splits the field for a one-row party layout: 'stepper' is the title and count stepper only, 'ages' is the age
 * selects only (nothing without a child); without it the field is both, as before.
 */
export function PartyAgesField({ kind, ages, max, onChange, part }: { kind: 'child' | 'infant'; ages: number[]; max: number; onChange: (ages: number[]) => void; part?: 'stepper' | 'ages' }) {
  const { t } = useT();
  const child = kind === 'child';
  const title = t(child ? PLAN_CHILD_LABEL : PLAN_INFANT_LABEL);
  const less = child ? t('Çocuk azalt') : t('Bebek azalt');
  const more = child ? t('Çocuk artır') : t('Bebek artır');
  const id = `planner-${kind}`;
  const fill = child ? NEW_CHILD_AGE : NEW_INFANT_AGE;
  const options = child ? CHILD_AGES : INFANT_AGES;
  const selects = ages.map((a, i) => (
    <label key={i} className="flex items-center gap-2 text-xs text-on-surface-variant">
      {child ? childAgeLabel(i, t) : infantAgeLabel(i, t)}
      <select value={a} className={select} onChange={e => onChange(ages.map((x, j) => (j === i ? Number(e.target.value) : x)))}>
        {options.map(n => <option key={n} value={n}>{n === 0 ? t('0 (1 yaşından küçük)') : t('{count} yaş', { count: n })}</option>)}
      </select>
    </label>
  ));
  if (part === 'ages') return ages.length ? <div className="flex flex-wrap items-center gap-3" data-testid={`planner-${kind}-ages`}>{selects}</div> : null;
  const stepperBox = (
    <div className="flex items-center gap-1" role="group" aria-labelledby={id}>
      <button type="button" aria-label={less} disabled={ages.length <= 0} onClick={() => onChange(resizeAges(ages, ages.length - 1, fill))} className={stepper}>
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">remove</span>
      </button>
      <span className="w-8 text-center text-sm font-semibold text-on-surface" aria-live="polite">{ages.length}</span>
      <button type="button" aria-label={more} disabled={ages.length >= max} onClick={() => onChange(resizeAges(ages, ages.length + 1, fill))} className={stepper}>
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
      </button>
    </div>
  );
  if (part === 'stepper') {
    return (
      <div data-testid={`planner-${kind}`}>
        <span className="mb-1 block text-xs font-medium text-on-surface-variant" id={id}>{title}</span>
        {stepperBox}
      </div>
    );
  }
  return (
    <div className="sm:col-span-2" data-testid={`planner-${kind}`}>
      <span className="mb-1 block text-xs font-medium text-on-surface-variant" id={id}>{title}</span>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1" role="group" aria-labelledby={id}>
          <button type="button" aria-label={less} disabled={ages.length <= 0} onClick={() => onChange(resizeAges(ages, ages.length - 1, fill))} className={stepper}>
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">remove</span>
          </button>
          <span className="w-8 text-center text-sm font-semibold text-on-surface" aria-live="polite">{ages.length}</span>
          <button type="button" aria-label={more} disabled={ages.length >= max} onClick={() => onChange(resizeAges(ages, ages.length + 1, fill))} className={stepper}>
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
          </button>
        </div>
        {ages.map((a, i) => (
          <label key={i} className="flex items-center gap-2 text-xs text-on-surface-variant">
            {child ? childAgeLabel(i, t) : infantAgeLabel(i, t)}
            <select value={a} className={select} onChange={e => onChange(ages.map((x, j) => (j === i ? Number(e.target.value) : x)))}>
              {options.map(n => <option key={n} value={n}>{n === 0 ? t('0 (1 yaşından küçük)') : t('{count} yaş', { count: n })}</option>)}
            </select>
          </label>
        ))}
      </div>
    </div>
  );
}

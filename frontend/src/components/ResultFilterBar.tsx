'use client';

// Sort and filter bar above flight and bus results (SEARCH-DISCOVERY-CONTRACT.md section 25).
// Controlled: the page owns the filters (kept in the URL) and passes the day's unfiltered rows for counts.
import { useId } from 'react';
import {
  SLOT_OPTIONS, SORT_OPTIONS, isDefault, summaryText, toggle,
  type ResultFilters, type ResultKind,
} from '@/lib/result-filters';
import { useT } from '@/lib/i18n-context';

interface Props {
  kind: ResultKind;
  value: ResultFilters;
  onChange: (next: ResultFilters) => void;
  /** company counts of the day's results (unfiltered); round trip: both legs together */
  companies: { name: string; count: number }[];
  /** cabin choices, empty when the day has a single cabin */
  cabins?: { key: string; label: string }[];
  total: number;
  shown: number;
}

const chip = (on: boolean) =>
  `inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
    on ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:border-outline'}`;

export function ResultFilterBar({ kind, value, onChange, companies, cabins = [], total, shown }: Props) {
  const id = useId();
  const { t } = useT();
  const groupLabel = kind === 'flight' ? t('Uçuşları sırala ve filtrele') : t('Seferleri sırala ve filtrele');
  const companyTitle = kind === 'flight' ? t('Havayolu') : t('Firma');
  // A selected company missing from the new day stays visible so it can be cleared.
  const listed = [...companies, ...value.companies.filter(c => !companies.some(x => x.name === c)).map(name => ({ name, count: 0 }))];
  const empty = total > 0 && shown === 0;
  const clear = () => onChange({ ...value, companies: [], slots: [], cabin: null });

  return (
    <div role="group" aria-label={groupLabel} data-testid="result-filters"
      className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-low p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span id={`${id}-sort`} className="font-display text-base text-on-surface">{t('Sıralama')}</span>
        <div role="radiogroup" aria-labelledby={`${id}-sort`} className="inline-flex flex-wrap rounded-lg border border-outline-variant bg-surface-container-lowest p-0.5">
          {SORT_OPTIONS.map(o => {
            const on = value.sort === o.key;
            return (
              <button key={o.key} type="button" role="radio" aria-checked={on} data-testid={`sort-${o.key}`}
                onClick={() => onChange({ ...value, sort: o.key })}
                className={`min-h-9 rounded-md px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${on ? 'bg-primary font-semibold text-on-primary' : 'text-on-surface-variant hover:text-on-surface'}`}>
                {t(o.label)}
              </button>
            );
          })}
        </div>
      </div>

      <fieldset className="flex flex-wrap items-center gap-2 border-t border-outline-variant pt-3">
        <legend className="sr-only">{t('Kalkış saati')}</legend>
        <span aria-hidden className="mr-1 w-20 text-xs text-on-surface-variant">{t('Kalkış')}</span>
        {SLOT_OPTIONS.map(s => {
          const on = value.slots.includes(s.key);
          return (
            <button key={s.key} type="button" aria-pressed={on} aria-label={`${t(s.label)} ${s.range}`} data-testid={`slot-${s.key}`}
              onClick={() => onChange({ ...value, slots: toggle(value.slots, s.key) })} className={chip(on)}>
              <span>{t(s.label)}</span>
              <span className={`num text-xs ${on ? 'text-on-primary' : 'text-on-surface-variant'}`}>{s.range}</span>
            </button>
          );
        })}
      </fieldset>

      {listed.length > 0 && (
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="sr-only">{companyTitle}</legend>
          <span aria-hidden className="mr-1 w-20 text-xs text-on-surface-variant">{companyTitle}</span>
          {listed.map(c => {
            const on = value.companies.includes(c.name);
            return (
              <label key={c.name} className={`${chip(on)} cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary`}>
                <input type="checkbox" className="sr-only" checked={on} aria-label={`${c.name} (${c.count})`}
                  onChange={() => onChange({ ...value, companies: toggle(value.companies, c.name) })} />
                <span aria-hidden className="material-symbols-outlined text-base leading-none">{on ? 'check' : 'add'}</span>
                <span>{c.name}</span>
                <span className={`num text-xs ${on ? 'text-on-primary' : 'text-on-surface-variant'}`}>({c.count})</span>
              </label>
            );
          })}
        </fieldset>
      )}

      {kind === 'flight' && (cabins.length > 1 || value.cabin) && (
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="sr-only">{t('Kabin')}</legend>
          <span aria-hidden className="mr-1 w-20 text-xs text-on-surface-variant">{t('Kabin')}</span>
          {(cabins.length > 1 ? cabins : [{ key: value.cabin ?? '', label: value.cabin === 'BUSINESS' ? 'Business' : value.cabin === 'ECONOMY' ? 'Ekonomi' : value.cabin ?? '' }]).map(c => {
            const on = value.cabin === c.key;
            return (
              <button key={c.key} type="button" aria-pressed={on} data-testid={`cabin-${c.key}`}
                onClick={() => onChange({ ...value, cabin: on ? null : c.key })} className={chip(on)}>{t(c.label)}</button>
            );
          })}
        </fieldset>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant pt-3">
        <p role="status" className="text-sm text-on-surface-variant" data-testid="result-summary">
          {empty ? t('Bu filtrelerle sonuç yok.') : <span className="tabular-nums">{summaryText(kind, total, shown, t)}</span>}
        </p>
        {!isDefault({ ...value, sort: 'price' }) && (
          <button type="button" onClick={clear}
            className="min-h-9 rounded-lg px-2 text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            {t('Filtreleri temizle')}
          </button>
        )}
      </div>
    </div>
  );
}

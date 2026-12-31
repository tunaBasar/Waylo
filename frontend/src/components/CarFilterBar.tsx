'use client';

// Sort and filter bar above the city car results (SEARCH-DISCOVERY-CONTRACT.md section 26), same look as
// ResultFilterBar (section 25). Controlled: the page owns the filters (kept in the URL) and passes the unfiltered offers.
import { useId } from 'react';
import {
  CAR_SORT_OPTIONS, CATEGORY_ORDER, FUEL_ORDER, TRANSMISSION_ORDER,
  carCompanyCounts, carOptions, carSummaryText, isDefaultCar, optionLabel,
  type CarFilters, type CarOption, type CarRow,
} from '@/lib/car-filters';
import { toggle } from '@/lib/result-filters';
import { CATEGORY_LABEL, FUEL_LABEL, TRANSMISSION_LABEL } from '@/lib/car';
import { useT } from '@/lib/i18n-context';

/** The label map in the reader's language. */
const translated = (map: Record<string, string>, t: (s: string) => string): Record<string, string> =>
  Object.fromEntries(Object.entries(map).map(([k, v]) => [k, t(v)]));

interface Props {
  value: CarFilters;
  onChange: (next: CarFilters) => void;
  offers: CarRow[];
  shown: number;
}

const chip = (on: boolean) =>
  `inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
    on ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:border-outline'}`;

/** A selected value missing from the results stays visible so it can be cleared. */
const withSelected = (opts: CarOption[], selected: string[], label: (k: string) => string): CarOption[] =>
  [...opts, ...selected.filter(k => !opts.some(o => o.key === k)).map(k => ({ key: k, label: label(k), count: 0 }))];

function ChipRow({ title, options, selected, onToggle, testid }: {
  title: string; options: CarOption[]; selected: string[]; onToggle: (k: string) => void; testid: string;
}) {
  if (options.length === 0) return null;
  return (
    <fieldset className="flex flex-wrap items-center gap-2">
      <legend className="sr-only">{title}</legend>
      <span aria-hidden className="mr-1 w-20 text-xs text-on-surface-variant">{title}</span>
      {options.map(o => {
        const on = selected.includes(o.key);
        return (
          <button key={o.key} type="button" aria-pressed={on} aria-label={optionLabel(o)} data-testid={`${testid}-${o.key}`}
            onClick={() => onToggle(o.key)} className={chip(on)}>
            <span>{o.label}</span>
            <span className={`num text-xs ${on ? 'text-on-primary' : 'text-on-surface-variant'}`}>({o.count})</span>
          </button>
        );
      })}
    </fieldset>
  );
}

export function CarFilterBar({ value, onChange, offers, shown }: Props) {
  const { t } = useT();
  const id = useId();
  const companies = carCompanyCounts(offers).map(c => ({ key: c.name, label: c.name, count: c.count }));
  const companyList = withSelected(companies, value.companies, k => k);
  const tr = translated(TRANSMISSION_LABEL, t);
  const fu = translated(FUEL_LABEL, t);
  const ca = translated(CATEGORY_LABEL, t);
  const total = offers.length;
  const empty = total > 0 && shown === 0;
  const clear = () => onChange({ ...value, companies: [], transmissions: [], fuels: [], categories: [] });

  return (
    <div role="group" aria-label={t('Araçları sırala ve filtrele')} data-testid="car-filters"
      className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-low p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span id={`${id}-sort`} className="font-display text-base text-on-surface">{t('Sıralama')}</span>
        <div role="radiogroup" aria-labelledby={`${id}-sort`} className="inline-flex flex-wrap rounded-lg border border-outline-variant bg-surface-container-lowest p-0.5">
          {CAR_SORT_OPTIONS.map(o => {
            const on = value.sort === o.key;
            return (
              <button key={o.key} type="button" role="radio" aria-checked={on} data-testid={`car-sort-${o.key}`}
                onClick={() => onChange({ ...value, sort: o.key })}
                className={`min-h-9 rounded-md px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${on ? 'bg-primary font-semibold text-on-primary' : 'text-on-surface-variant hover:text-on-surface'}`}>
                {t(o.label)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2 border-t border-outline-variant pt-3">
        {(companies.length > 1 || value.companies.length > 0) && (
          <ChipRow title={t('Firma')} testid="car-company" options={companyList} selected={value.companies}
            onToggle={k => onChange({ ...value, companies: toggle(value.companies, k) })} />
        )}
        <ChipRow title={t('Vites')} testid="car-transmission" selected={value.transmissions}
          options={withSelected(carOptions(offers, 'transmission', TRANSMISSION_ORDER, tr), value.transmissions, k => tr[k] ?? k)}
          onToggle={k => onChange({ ...value, transmissions: toggle(value.transmissions, k) })} />
        <ChipRow title={t('Yakıt')} testid="car-fuel" selected={value.fuels}
          options={withSelected(carOptions(offers, 'fuelType', FUEL_ORDER, fu), value.fuels, k => fu[k] ?? k)}
          onToggle={k => onChange({ ...value, fuels: toggle(value.fuels, k) })} />
        <ChipRow title={t('Sınıf')} testid="car-category" selected={value.categories}
          options={withSelected(carOptions(offers, 'category', CATEGORY_ORDER, ca), value.categories, k => ca[k] ?? k)}
          onToggle={k => onChange({ ...value, categories: toggle(value.categories, k) })} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant pt-3">
        <p role="status" className="text-sm text-on-surface-variant" data-testid="result-summary">
          <span className="tabular-nums">{carSummaryText(total, shown, t)}</span>
        </p>
        {(empty || !isDefaultCar({ ...value, sort: 'price' })) && (
          <button type="button" onClick={clear}
            className="min-h-9 rounded-lg px-2 text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            {t('Filtreleri temizle')}
          </button>
        )}
      </div>
    </div>
  );
}

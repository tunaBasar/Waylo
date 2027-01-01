'use client';

// Sort and filter bar above the hotel results (SEARCH-DISCOVERY-CONTRACT.md section 28), same look as ResultFilterBar
// and CarFilterBar. Controlled: the page owns the filters (kept in the URL) and passes the unfiltered list.
import { useId } from 'react';
import {
  HOTEL_SORT_OPTIONS, STAR_ORDER, clearHotelFilters, hasHotelFilters, hotelCounts, hotelSummaryText,
  type HotelFilters, type HotelRow,
} from '@/lib/hotel-filters';
import { useT } from '@/lib/i18n-context';

interface Props {
  value: HotelFilters;
  onChange: (next: HotelFilters) => void;
  hotels: HotelRow[];
  shown: number;
  /** All hotels of the list when only the first page is loaded, so the line matches the count in the heading. */
  total?: number;
}

const chip = (on: boolean) =>
  `inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
    on ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:border-outline'}`;

function Chip({ label, count, on, onClick, testid }: { label: string; count: number; on: boolean; onClick: () => void; testid: string }) {
  return (
    <button type="button" aria-pressed={on} aria-label={`${label} (${count})`} data-testid={testid} onClick={onClick} className={chip(on)}>
      <span>{label}</span>
      <span className={`num text-xs ${on ? 'text-on-primary' : 'text-on-surface-variant'}`}>({count})</span>
    </button>
  );
}

export function HotelFilterBar({ value, onChange, hotels, shown, total: allHotels }: Props) {
  const { t } = useT();
  const id = useId();
  const c = hotelCounts(hotels);
  const total = Math.max(hotels.length, allHotels ?? 0);
  const empty = total > 0 && shown === 0;
  // A chip is shown when a hotel matches it, or while it is selected so it can be cleared.
  const stars = STAR_ORDER.filter(s => c.stars[s] > 0 || value.stars.includes(s));
  const toggleStar = (s: number) =>
    onChange({ ...value, stars: value.stars.includes(s) ? value.stars.filter(x => x !== s) : [...value.stars, s] });
  const extras = c.score4 > 0 || value.score4 || c.free > 0 || value.free || c.breakfast > 0 || value.breakfast;

  return (
    <div role="group" aria-label={t('Otelleri sırala ve filtrele')} data-testid="hotel-filters"
      className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-low p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span id={`${id}-sort`} className="font-display text-base text-on-surface">{t('Sıralama')}</span>
        <div role="radiogroup" aria-labelledby={`${id}-sort`} className="inline-flex flex-wrap rounded-lg border border-outline-variant bg-surface-container-lowest p-0.5">
          {HOTEL_SORT_OPTIONS.map(o => {
            const on = value.sort === o.key;
            return (
              <button key={o.key} type="button" role="radio" aria-checked={on} data-testid={`hotel-sort-${o.key}`}
                onClick={() => onChange({ ...value, sort: o.key })}
                className={`min-h-11 rounded-md px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${on ? 'bg-primary font-semibold text-on-primary' : 'text-on-surface-variant hover:text-on-surface'}`}>
                {t(o.label)}
              </button>
            );
          })}
        </div>
      </div>

      {(stars.length > 0 || extras) && (
        <div className="space-y-2 border-t border-outline-variant pt-3">
          {stars.length > 0 && (
            <fieldset className="flex flex-wrap items-center gap-2">
              <legend className="sr-only">{t('Yıldız')}</legend>
              <span aria-hidden className="mr-1 w-20 text-xs text-on-surface-variant">{t('Yıldız')}</span>
              {stars.map(s => (
                <Chip key={s} label={t('{count} yıldız', { count: s })} count={c.stars[s]} on={value.stars.includes(s)}
                  onClick={() => toggleStar(s)} testid={`hotel-stars-${s}`} />
              ))}
            </fieldset>
          )}
          {extras && (
            <fieldset className="flex flex-wrap items-center gap-2">
              <legend className="sr-only">{t('Öne çıkanlar')}</legend>
              <span aria-hidden className="mr-1 w-20 text-xs text-on-surface-variant">{t('Öne çıkanlar')}</span>
              {(c.score4 > 0 || value.score4) && (
                <Chip label={t('Puanı 4 ve üzeri')} count={c.score4} on={value.score4}
                  onClick={() => onChange({ ...value, score4: !value.score4 })} testid="hotel-score-4" />
              )}
              {(c.free > 0 || value.free) && (
                <Chip label={t('Ücretsiz iptal')} count={c.free} on={value.free}
                  onClick={() => onChange({ ...value, free: !value.free })} testid="hotel-free" />
              )}
              {(c.breakfast > 0 || value.breakfast) && (
                <Chip label={t('Kahvaltı dahil')} count={c.breakfast} on={value.breakfast}
                  onClick={() => onChange({ ...value, breakfast: !value.breakfast })} testid="hotel-breakfast" />
              )}
            </fieldset>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant pt-3">
        <p role="status" className="text-sm text-on-surface-variant" data-testid="result-summary">
          <span className="tabular-nums">{hotelSummaryText(total, shown, t)}</span>
        </p>
        {(empty || hasHotelFilters(value)) && (
          <button type="button" onClick={() => onChange(clearHotelFilters(value))}
            className="min-h-11 rounded-lg px-2 text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            {t('Filtreleri temizle')}
          </button>
        )}
      </div>
    </div>
  );
}

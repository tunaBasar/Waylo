'use client';

/**
 * DECISIONS-3112 8.3 "/turlar" with decision D127, finding a tour: place, departure city, date range (with quick months),
 * number of days, price per person and the sort, all in the address (shareable, the back button works). The list is asked
 * once per search, not per key stroke. Below lg the filters fold behind one button with the number of active filters.
 */
import { FormEvent, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { connectionErrorText } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';
import { DateField } from '@/components/calendar/DateField';
import { PlaceTypeahead } from '@/components/PlaceTypeahead';
import { FilterFold, SEARCH_BUTTON, SEARCH_FIELD, SEARCH_LABEL } from '@/components/search/SearchFold';
import { foldPlace, type PlaceFetcher } from '@/lib/places';
import { durationLabel, formatDate, formatTry, tourApi, tourPhotoSrc, type TourCard } from '@/lib/tours';
import {
  DAYS_OPTIONS, EMPTY_FILTERS, SORT_OPTIONS, activeFilterCount, emptyToursText, parseTourFilters, quickMonths, resultCountText,
  tourApiQuery, tourFiltersQuery, type DaysBucket, type TourFilters, type TourSort,
} from '@/lib/tour-search';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 12;

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Suggestions from the places on sale (GET /api/tours/places, read once), filtered by the typed text. */
function usePlaceFetcher(): PlaceFetcher {
  const cache = useRef<Promise<{ name: string; tours: number }[]> | null>(null);
  return useMemo<PlaceFetcher>(() => async q => {
    cache.current ??= tourApi.places().then(r => r.data ?? []).catch(() => { cache.current = null; return []; });
    const text = foldPlace(q);
    const all = await cache.current;
    return all.filter(p => !text || foldPlace(p.name).includes(text)).slice(0, 8).map(p => ({ key: foldPlace(p.name), label: p.name, value: p.name }));
  }, []);
}

function Card({ t: tour }: { t: TourCard }) {
  const { t, locale } = useT();
  const src = tourPhotoSrc(tour.coverUrl);
  // a photo that does not load shows the same placeholder as a tour without a photo
  const [broken, setBroken] = useState(false);
  const minimum = tour.guaranteed ? t('Kesin hareket')
    : tour.minPeople && tour.minPeople >= 2 && typeof tour.sold === 'number' && tour.sold > 0
      ? t('En az {min} kişiyle kesinleşir, şu an {count} kişi.', { min: tour.minPeople, count: tour.sold }) : null;
  return (
    <Link href={`/turlar/${tour.id}`}
      className="group block overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest transition-colors hover:border-primary/60 active:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
      {/* eslint-disable-next-line @next/next/no-img-element -- photos come from the API host */}
      {src && !broken ? <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className="aspect-[4/3] w-full object-cover" />
        : <div className="flex aspect-[4/3] w-full items-center justify-center bg-surface-container" aria-hidden="true">
            <span aria-hidden="true" className="material-symbols-outlined text-[40px] text-on-surface-variant">tour</span>
          </div>}
      <div className="space-y-1 p-4">
        <h3 className="text-base font-semibold text-on-surface group-hover:text-primary">{tour.title}</h3>
        <p className="text-sm text-on-surface-variant">{t('{city} kalkışlı, {duration}', { city: tour.departureCity, duration: durationLabel(t, tour.days, tour.nights) })}</p>
        {tour.places.length > 0 && <p className="line-clamp-1 text-sm text-on-surface-variant">{tour.places.join(', ')}</p>}
        <p className="pt-1 text-sm text-on-surface">
          {t('Kişi başı {price}\'den başlayan', { price: formatTry(tour.priceFrom, locale) })} <ApproxForeign amount={tour.priceFrom} />
        </p>
        {/* z4: the price starts at the departure city; getting there is the buyer's own trip */}
        <p className="text-xs text-on-surface-variant">{t('Kalkış: {city}. Oraya yolculuk fiyata dahil değil.', { city: tour.departureCity })}</p>
        <p className="text-xs text-on-surface-variant">
          {tour.nextDeparture ? t('En yakın kalkış {date}', { date: formatDate(tour.nextDeparture, locale) }) : t('Şu anda satışta kalkış yok')}, {tour.agencyName}
        </p>
        {minimum && (
          <p className={cn('text-xs font-semibold', tour.guaranteed ? 'text-primary' : 'text-on-surface-variant')} data-testid="tour-card-minimum">{minimum}</p>
        )}
      </div>
    </Link>
  );
}

/** One group of toggle chips (radio semantics): "Kaç gün", quick months. */
function Chips<V extends string>({ legend, options, value, onChange }: {
  legend: string; options: { value: V; label: string }[]; value: V; onChange: (v: V) => void;
}) {
  return (
    <fieldset>
      <legend className={SEARCH_LABEL}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(o => (
          <button key={o.value || 'all'} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
            className={cn('min-h-11 rounded-full border px-4 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98]',
              value === o.value ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:border-primary/60')}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function TourList() {
  const { t } = useT();
  const params = useSearchParams();
  const router = useRouter();
  const formId = useId();
  const applied = useMemo(() => parseTourFilters(k => params.get(k)), [params]);
  const key = tourApiQuery(applied, PAGE_SIZE);
  const [draft, setDraft] = useState<TourFilters>(applied);
  const [state, setState] = useState<{ key: string; items: TourCard[]; total: number; error: string | null } | null>(null);
  const fetchPlaces = usePlaceFetcher();
  const today = localToday();
  const months = useMemo(() => quickMonths(today), [today]);

  // the address is the truth: back and forward bring the form along
  useEffect(() => { void Promise.resolve().then(() => setDraft(applied)); }, [applied]);

  useEffect(() => {
    let alive = true;
    tourApi.search(key)
      .then(r => { if (alive) setState({ key, items: r.data?.items ?? [], total: r.data?.total ?? 0, error: null }); })
      .catch((e: unknown) => { if (alive) setState({ key, items: [], total: 0, error: connectionErrorText(e) ?? t('Turlar yüklenemedi. Lütfen tekrar deneyin.') }); });
    return () => { alive = false; };
  }, [key, t]);

  const go = (f: TourFilters) => {
    const q = tourFiltersQuery(f);
    router.push(q ? `/turlar?${q}` : '/turlar');
  };
  // i5-3: after "Ara" the focus goes to the result count heading when the list has loaded
  const focusResults = useRef(false);
  useEffect(() => {
    if (focusResults.current && state && state.key === key) { focusResults.current = false; document.getElementById('tour-results-title')?.focus(); }
  }, [state, key]);
  function submit(e: FormEvent) {
    e.preventDefault();
    focusResults.current = true;
    const price = draft.maxPrice.replace(/\D/g, '');
    go({ ...draft, maxPrice: price && Number(price) > 0 ? String(Number(price)) : '', page: 0 });
  }
  const set = (patch: Partial<TourFilters>) => setDraft(d => ({ ...d, ...patch }));
  const month = months.find(m => m.dateFrom === draft.dateFrom && m.dateTo === draft.dateTo)?.dateFrom ?? '';

  const current = state && state.key === key ? state : null;
  const count = activeFilterCount(applied);
  const pages = current ? Math.ceil(current.total / PAGE_SIZE) : 0;
  return (
    <div className="space-y-space-md">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-on-surface">{t('Turlar')}</h1>
        <p className="mt-1 text-sm text-on-surface-variant">{t('TÜRSAB üyesi seyahat acentelerinin rehberli paket turları. Program, fiyat ve iptal koşulları her turun sayfasında.')}</p>
      </div>
      <form id={formId} onSubmit={submit} role="search" aria-label={t('Tur ara')}
        className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-low p-3 sm:p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <PlaceTypeahead label={t('Nereye')} text={draft.to} onTextChange={v => set({ to: v })} onSelect={o => { if (o) set({ to: o.value }); }}
            fetchOptions={fetchPlaces} placeholder={t('Yer veya tur adı')} />
          <PlaceTypeahead label={t('Nereden')} text={draft.from} onTextChange={v => set({ from: v })} onSelect={o => { if (o) set({ from: o.value }); }}
            fetchOptions={fetchPlaces} placeholder={t('Tüm şehirler')} />
        </div>
        <FilterFold activeCount={count}>
          <div className="space-y-3">
            <fieldset>
              <legend className={SEARCH_LABEL}>{t('Tarih aralığı')}</legend>
              <p className="text-xs text-on-surface-variant">{t('Bu tarihler arasında başlayıp biten turlar gösterilir.')}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <DateField kind="filter" ariaLabel={t('İlk tarih')} min={today} value={draft.dateFrom}
                  onChange={d => set({ dateFrom: d, dateTo: draft.dateTo && d && draft.dateTo < d ? '' : draft.dateTo })} />
                <DateField kind="filter" ariaLabel={t('Son tarih')} min={draft.dateFrom || today} value={draft.dateTo} onChange={d => set({ dateTo: d })} />
              </div>
            </fieldset>
            <Chips legend={t('Ay seçin')} value={month}
              options={months.map(m => ({ value: m.dateFrom, label: t(m.label) }))}
              onChange={v => { const m = months.find(x => x.dateFrom === v); if (m) set(month === v ? { dateFrom: '', dateTo: '' } : { dateFrom: m.dateFrom, dateTo: m.dateTo }); }} />
            <Chips<DaysBucket> legend={t('Kaç gün')} value={draft.days} options={DAYS_OPTIONS.map(o => ({ value: o.value, label: t(o.label) }))}
              onChange={v => set({ days: v })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={SEARCH_LABEL}>{t('Kişi başı en çok (TL, kalkış şehrine yol hariç)')}</span>
                <input inputMode="numeric" value={draft.maxPrice} maxLength={7} onChange={e => set({ maxPrice: e.target.value.replace(/\D/g, '') })}
                  placeholder={t('Sınır yok')} className={SEARCH_FIELD} />
              </label>
              <label className="block">
                <span className={SEARCH_LABEL}>{t('Sırala')}</span>
                <select value={draft.sort} onChange={e => set({ sort: e.target.value as TourSort })} className={SEARCH_FIELD}>
                  {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{t(o.label)}</option>)}
                </select>
              </label>
            </div>
          </div>
        </FilterFold>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={cn(SEARCH_BUTTON, 'sm:w-auto sm:px-8')}>{t('Tur ara')}</button>
          {(count > 0 || applied.sort !== 'date') && (
            <button type="button" onClick={() => { setDraft(EMPTY_FILTERS); go(EMPTY_FILTERS); }}
              className="min-h-11 rounded-lg px-3 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              {t('Filtreleri temizle')}
            </button>
          )}
        </div>
      </form>
      <p className="sr-only" role="status" aria-live="polite">{current && !current.error ? resultCountText(current.total, t) : ''}</p>
      {!current && <p className="py-12 text-center text-sm text-on-surface-variant">{t('Turlar yükleniyor...')}</p>}
      {current?.error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{current.error}</p>}
      {current && !current.error && current.items.length === 0 && (
        <div className="space-y-3 py-12 text-center">
          <p className="text-sm text-on-surface-variant" data-testid="tours-empty">{emptyToursText(applied, t)}</p>
          {count > 0 && (
            <button type="button" onClick={() => { setDraft(EMPTY_FILTERS); go(EMPTY_FILTERS); }}
              className="min-h-11 rounded-lg border border-outline-variant px-4 text-sm font-semibold text-primary hover:bg-surface-container active:bg-surface-container-high">
              {t('Filtreleri temizle')}
            </button>
          )}
        </div>
      )}
      {current && current.items.length > 0 && (
        <section aria-labelledby="tour-results-title" className="space-y-space-md">
          <h2 id="tour-results-title" tabIndex={-1} className="outline-none focus-visible:outline-2 focus-visible:outline-primary text-sm font-semibold text-on-surface-variant">{resultCountText(current.total, t)}</h2>
          <ul className="grid gap-space-md sm:grid-cols-2 lg:grid-cols-3">
            {current.items.map(tour => <li key={tour.id}><Card t={tour} /></li>)}
          </ul>
          {pages > 1 && (
            <nav aria-label={t('Sayfalar')} className="flex items-center justify-center gap-3">
              <button type="button" disabled={applied.page === 0} onClick={() => go({ ...applied, page: applied.page - 1 })}
                className="min-h-11 rounded-lg border border-outline-variant px-4 text-sm font-semibold text-on-surface disabled:opacity-50 active:bg-surface-container">{t('Önceki')}</button>
              <span className="text-sm text-on-surface-variant">{t('Sayfa {page} / {pages}', { page: applied.page + 1, pages })}</span>
              <button type="button" disabled={applied.page + 1 >= pages} onClick={() => go({ ...applied, page: applied.page + 1 })}
                className="min-h-11 rounded-lg border border-outline-variant px-4 text-sm font-semibold text-on-surface disabled:opacity-50 active:bg-surface-container">{t('Sonraki')}</button>
            </nav>
          )}
        </section>
      )}
    </div>
  );
}

export default function ToursPage() {
  return (
    <Suspense fallback={<p className="py-12 text-center text-sm text-on-surface-variant">Turlar yükleniyor...</p>}>
      <TourList />
    </Suspense>
  );
}

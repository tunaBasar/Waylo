'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { todayIso } from '@/lib/hotel-stay';
import { ApiError } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { hotelCoverUrl } from '@/lib/hotel-media';
import { CoverCredit } from '@/components/CoverCredit';
import { scoreLabel } from '@/lib/reviews';
import { FavouriteError, FavouriteHeart, useFavourites } from '@/components/FavouriteHeart';
import {
  PLAN_PAGE_SIZE, budgetText, planErrorText, clampAdults, ddMM, emptyText, parseFrom, parseMaxPrice, parseSort, planApi, savePlan, windowText,
  type DiscoverItem, type PlanSort,
} from '@/lib/plan';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';
const SORTS: Array<{ key: PlanSort; label: string }> = [
  { key: 'price', label: 'Fiyat' }, { key: 'rating', label: 'Puan' }, { key: 'stars', label: 'Yildiz' },
];

interface Results { key: string; items: DiscoverItem[]; total: number | null; page: number; error: string | null }

function PlanResults() {
  const params = useSearchParams();
  const { favouriteIds, busyIds, toggle: toggleFavourite, error: favouriteError, clearError: clearFavouriteError } = useFavourites();
  const city = (params.get('city') ?? '').trim();
  const adults = clampAdults(params.get('adults'));
  const [today] = useState(todayIso);
  const from = parseFrom(params.get('from'), today);
  const maxPrice = parseMaxPrice(params.get('maxPrice'));
  const [sort, setSort] = useState<PlanSort>(parseSort(params.get('sort')));
  const [results, setResults] = useState<Results | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const key = `${city}|${adults}|${from}|${sort}|${maxPrice ?? ''}`;

  useEffect(() => {
    if (!city) return;
    let alive = true;
    planApi.discover({ city, adults, from, page: 0, sort, maxPrice })
      .then(res => { if (alive) setResults({ key, items: res.body?.data ?? [], total: res.total, page: 0, error: null }); })
      .catch((err: unknown) => {
        if (alive) setResults({ key, items: [], total: null, page: 0, error: err instanceof ApiError ? planErrorText(err.code, err.message) : err instanceof Error ? err.message : 'Oteller yuklenemedi.' });
      });
    return () => { alive = false; };
  }, [city, adults, from, sort, maxPrice, key]);

  function more() {
    if (!results) return;
    const next = results.page + 1;
    setLoadingMore(true);
    planApi.discover({ city, adults, from, page: next, sort, maxPrice })
      .then(res => setResults(r => (r && r.key === key ? { ...r, items: [...r.items, ...(res.body?.data ?? [])], total: res.total ?? r.total, page: next } : r)))
      .catch((err: unknown) => setResults(r => (r ? { ...r, error: err instanceof ApiError ? planErrorText(err.code, err.message) : err instanceof Error ? err.message : 'Oteller yuklenemedi.' } : r)))
      .finally(() => setLoadingMore(false));
  }

  function pick(h: DiscoverItem) {
    savePlan({ city, adults, from, ...(maxPrice ? { maxPrice } : {}), hotel: { id: h.id, name: h.name, city: h.city } });
  }

  if (!city) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-on-surface-variant">Once bir tatil sehri secin.</p>
        <Link href="/" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">Ana sayfaya don</Link>
      </div>
    );
  }

  const current = results && results.key === key ? results : null;
  const hasMore = !!current && (current.total == null ? current.items.length === (current.page + 1) * PLAN_PAGE_SIZE : current.items.length < current.total);

  return (
    <div className="space-y-space-md">
      <Link href="/" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span> Sehri degistir
      </Link>
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-on-surface">{city} otelleri</h2>
        <p className="mt-0.5 font-mono text-xs text-on-surface-variant">{windowText(from, today)} · {adults} yetiskin{budgetText(maxPrice)}</p>
      </div>
      <FavouriteError message={favouriteError} onClose={clearFavouriteError} />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Siralama">
        {SORTS.map(s => (
          <button key={s.key} type="button" aria-pressed={sort === s.key} onClick={() => setSort(s.key)}
            className={`min-h-11 rounded-full px-4 text-sm font-medium shadow-sm ${sort === s.key ? 'bg-primary text-on-primary' : 'bg-surface-container-lowest text-on-surface'}`}>
            {s.label}
          </button>
        ))}
      </div>

      {!current && <p className="py-12 text-center text-sm text-on-surface-variant">Oteller yukleniyor...</p>}
      {current?.error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{current.error}</p>}
      {current && !current.error && current.items.length === 0 && (
        <div className="py-12 text-center">
          <span className="material-symbols-outlined mb-3 block text-5xl text-outline" aria-hidden="true">hotel</span>
          <p className="text-sm text-on-surface-variant">{emptyText(maxPrice)}</p>
        </div>
      )}
      {current && current.items.length > 0 && (
        <ul className="grid gap-space-sm sm:grid-cols-2 lg:grid-cols-3">
          {current.items.map(h => {
            const cover = hotelCoverUrl(API_BASE, h);
            const score = h.reviewCount ? scoreLabel(h.averageScore) : null;
            return (
              <li key={h.id} className="relative">
                <FavouriteHeart hotelId={h.id} favourite={favouriteIds.includes(h.id)} busy={busyIds.includes(h.id)} onToggle={toggleFavourite} className="absolute right-2 top-2 z-10" />
                <Link href={`/plan/hotel/${encodeURIComponent(h.id)}`} onClick={() => pick(h)} data-testid="plan-hotel-card"
                  className="block overflow-hidden rounded-xl bg-surface-container-lowest shadow-sm transition-shadow hover:shadow-md">
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover} alt={h.name} loading="lazy" className="h-40 w-full object-cover" />
                  ) : (
                    <div className="flex h-40 w-full items-center justify-center bg-surface-container">
                      <span className="material-symbols-outlined text-5xl text-outline" aria-hidden="true">hotel</span>
                    </div>
                  )}
                  {cover && <CoverCredit credit={h.coverCredit} className="px-4 pt-1" />}
                  <div className="space-y-1 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-warning" aria-label={`${h.starRating} yildiz`}>{'★'.repeat(h.starRating)}</span>
                      {score && <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-xs font-semibold text-on-surface">{score} / 5</span>}
                    </div>
                    <h3 className="text-base font-semibold text-on-surface">{h.name}</h3>
                    <p className="text-xs text-on-surface-variant">{h.city}</p>
                    {h.fromPrice && (
                      <p className="text-sm text-on-surface">Gecelik <span className="font-bold text-primary">{formatCurrency(h.fromPrice.amount, h.fromPrice.currency)}</span>&apos;den baslayan</p>
                    )}
                    {h.fromDate && <p className="text-xs text-on-surface-variant">En uygun gece: {ddMM(h.fromDate)}</p>}
                    <p className="text-xs text-on-surface-variant">{h.availableNights} musait gece</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {hasMore && (
        <div className="text-center">
          <button type="button" onClick={more} disabled={loadingMore}
            className="min-h-11 rounded-lg border border-outline-variant px-5 text-sm font-medium text-primary disabled:opacity-50">
            {loadingMore ? 'Yukleniyor...' : 'Daha fazla otel'}
          </button>
        </div>
      )}
    </div>
  );
}

export default function PlanPage() {
  return <Suspense fallback={null}><PlanResults /></Suspense>;
}

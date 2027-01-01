'use client';

import { exactDatesText, nightsBetween, parseTo } from '@/lib/plan-dates';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { AmenityEmpty, AmenityFilterButton } from '@/components/AmenityFilter';
import { amenityParam, parseAmenityParam } from '@/lib/hotel-amenities';
import { useT } from '@/lib/i18n-context';
import { todayIso } from '@/lib/hotel-stay';
import { ApiError } from '@/lib/api';
import { hotelCoverUrl } from '@/lib/hotel-media';
import { HotelPhotoCard } from '@/components/hotel/HotelPhotoCard';
import { agesOf, planPartyText } from '@/lib/plan-party';
import { FavouriteError, FavouriteHeart, useFavourites } from '@/components/FavouriteHeart';
import {
  PLAN_PAGE_SIZE, budgetText, planErrorText, clampAdults, customRooms, ddMM, emptyText, loadPlan, parseFrom, parseMaxPrice, parsePlanRooms, parseSort, partyChildren, planApi, planChildrenAges, planListHeading, planUrl, roomsSubtitle, savePlan, windowText,
  type DiscoverItem, type PlanSort,
} from '@/lib/plan';
import { moreRoomsOf, nightlyForText, planRoomsEmptyButton } from '@/lib/rooms';
import { areaEmptyText, areaHeading, othersHeading, splitByArea } from '@/lib/hotel-area';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';
const SORTS: Array<{ key: PlanSort; label: string }> = [
  { key: 'price', label: 'Fiyat' }, { key: 'rating', label: 'Puan' }, { key: 'stars', label: 'Yıldız' },
];

interface Results { key: string; items: DiscoverItem[]; total: number | null; page: number; error: string | null }

function PlanResults() {
  const params = useSearchParams();
  const { t, locale } = useT();
  const { favouriteIds, busyIds, toggle: toggleFavourite, error: favouriteError, clearError: clearFavouriteError } = useFavourites();
  const city = (params.get('city') ?? '').trim();
  const area = (params.get('area') ?? '').trim() || null;
  const adults = clampAdults(params.get('adults'));
  const [today] = useState(todayIso);
  const from = parseFrom(params.get('from'), today);
  // topic 2: an exact stay (to = check-out) searches only those nights and opens the hotel with the dates set
  const to = parseTo(params.get('to'), from);
  const maxPrice = parseMaxPrice(params.get('maxPrice'));
  const [sort, setSort] = useState<PlanSort>(parseSort(params.get('sort')));
  const [party, setParty] = useState<{ key: string; ages: ReturnType<typeof agesOf> } | null>(null);
  useEffect(() => {
    void Promise.resolve().then(() => { const p = loadPlan(); setParty({ key: `${city}|${adults}`, ages: p && p.city === city && p.adults === adults ? agesOf(p) : {} }); });
  }, [city, adults]);
  // The plan's children and infants are read after mount; the search waits for them so it runs once.
  const partyNow = party && party.key === `${city}|${adults}` ? party.ages : null;
  const childrenAges = planChildrenAges(partyNow);
  // PERSONA-FIXES 13.5: `rooms` of the address, else the party default (old links carry none)
  const rooms = parsePlanRooms(params.get('rooms'), adults, partyChildren(partyNow));
  const [results, setResults] = useState<Results | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  // D123 5.4: amenities stay in the address; unknown codes are dropped here, the server filters on the rest.
  const router = useRouter();
  const amenities = parseAmenityParam(params.getAll('amenities'));
  const setAmenities = (codes: string[]) => {
    const next = new URLSearchParams(params.toString());
    if (amenityParam(codes)) next.set('amenities', amenityParam(codes)); else next.delete('amenities');
    router.replace(`/plan?${next.toString()}`, { scroll: false });
  };
  const key = `${city}|${adults}|${from}|${to ?? ''}|${sort}|${maxPrice ?? ''}|${rooms}|${partyNow ? childrenAges.join(',') : 'wait'}|${amenityParam(amenities)}`;

  useEffect(() => {
    if (!city || !partyNow) return;
    let alive = true;
    planApi.discover({ city, adults, rooms, from, page: 0, sort, maxPrice, childrenAges, amenities, ...(to ? { days: nightsBetween(from, to) } : {}) })
      .then(res => { if (alive) setResults({ key, items: res.body?.data ?? [], total: res.total, page: 0, error: null }); })
      .catch((err: unknown) => {
        if (alive) setResults({ key, items: [], total: null, page: 0, error: err instanceof ApiError ? planErrorText(err.code, err.message, t) : err instanceof Error ? err.message : t('Oteller yüklenemedi.') });
      });
    return () => { alive = false; };
    // childrenAges and partyNow are covered by `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, adults, from, sort, maxPrice, key]);

  function more() {
    if (!results) return;
    const next = results.page + 1;
    setLoadingMore(true);
    planApi.discover({ city, adults, rooms, from, page: next, sort, maxPrice, childrenAges, amenities, ...(to ? { days: nightsBetween(from, to) } : {}) })
      .then(res => setResults(r => (r && r.key === key ? { ...r, items: [...r.items, ...(res.body?.data ?? [])], total: res.total ?? r.total, page: next } : r)))
      .catch((err: unknown) => setResults(r => (r ? { ...r, error: err instanceof ApiError ? planErrorText(err.code, err.message, t) : err instanceof Error ? err.message : t('Oteller yüklenemedi.') } : r)))
      .finally(() => setLoadingMore(false));
  }

  function pick(h: DiscoverItem) {
    // The party's children and infants (home form) stay with the plan of the same city.
    const prev = loadPlan();
    const ages = prev && prev.city === city && prev.adults === adults ? agesOf(prev) : {};
    const own = customRooms(rooms, adults, partyChildren(ages));
    savePlan({ city, ...(area ? { area } : {}), adults, ...(own ? { rooms: own } : {}), from, ...(maxPrice ? { maxPrice } : {}), ...ages, hotel: { id: h.id, name: h.name, city: h.city }, ...(to ? { checkIn: from, checkOut: to } : {}) });
  }

  if (!city) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-on-surface-variant">{t('Önce bir tatil şehri seçin.')}</p>
        <Link href="/" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">{t('Ana sayfaya dön')}</Link>
      </div>
    );
  }

  const current = results && results.key === key ? results : null;
  const hasMore = !!current && (current.total == null ? current.items.length === (current.page + 1) * PLAN_PAGE_SIZE : current.items.length < current.total);

  return (
    <div className="space-y-space-md">
      <Link href="/" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span> {t('Şehri değiştir')}
      </Link>
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-on-surface">{planListHeading(city, area, t)}</h2>
        <p className="mt-0.5 num text-xs text-on-surface-variant">{to ? exactDatesText(from, to, t) : windowText(from, today, t)} · {planPartyText(adults, partyNow, t)}{roomsSubtitle(rooms, t)}{budgetText(maxPrice, t)}</p>
      </div>
      <FavouriteError message={favouriteError} onClose={clearFavouriteError} />
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('Sıralama')}>
        {SORTS.map(s => (
          <button key={s.key} type="button" aria-pressed={sort === s.key} onClick={() => setSort(s.key)}
            className={`min-h-11 rounded-full px-4 text-sm font-medium shadow-sm transition active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${sort === s.key ? 'bg-primary text-on-primary hover:bg-primary-hover' : 'bg-surface-container-lowest text-on-surface hover:bg-surface-container-high'}`}>
            {t(s.label)}
          </button>
        ))}
        <AmenityFilterButton value={amenities} onChange={setAmenities} />
      </div>

      {!current && <p className="py-12 text-center text-sm text-on-surface-variant">{t('Oteller yükleniyor...')}</p>}
      {current?.error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{current.error}</p>}
      {current && !current.error && current.items.length === 0 && amenities.length > 0 && <AmenityEmpty codes={amenities} onClear={() => setAmenities([])} />}
      {current && !current.error && current.items.length === 0 && amenities.length === 0 && (
        <div className="py-12 text-center">
          <span className="material-symbols-outlined mb-3 block text-5xl text-outline" aria-hidden="true">hotel</span>
          <p className="text-sm text-on-surface-variant">{emptyText(maxPrice, rooms, adults, partyChildren(partyNow), t)}</p>
          {moreRoomsOf(rooms, adults, partyChildren(partyNow)) !== null && (
            <Link href={`${planUrl(city, adults, from, maxPrice, area, customRooms(rooms + 1, adults, partyChildren(partyNow)))}${to ? `&to=${to}` : ''}`} data-testid="plan-more-rooms"
              className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-outline-variant px-5 text-sm font-medium text-primary hover:bg-surface-container-high">
              {planRoomsEmptyButton(rooms + 1, t)}
            </Link>
          )}
        </div>
      )}
      {current && current.items.length > 0 && (() => {
        const card = (h: DiscoverItem) => (
            <li key={h.id}>
              <HotelPhotoCard href={`/plan/hotel/${encodeURIComponent(h.id)}${amenityParam(amenities) ? `?amenities=${encodeURIComponent(amenityParam(amenities))}` : ''}`} onClick={() => pick(h)} testId="plan-hotel-card"
                name={h.name} town={h.city} coverUrl={hotelCoverUrl(API_BASE, h)} coverCredit={h.coverCredit}
                averageScore={h.averageScore} reviewCount={h.reviewCount} starRating={h.starRating}
                nightly={h.fromPrice ?? null} nightlyLabel={rooms >= 2 ? nightlyForText(rooms, t) : t('En ucuz gece')} priceDecimals
                detail={<>
                  {h.fromDate && <p>{t('En uygun gece:')} <span className="num">{ddMM(h.fromDate, locale)}</span></p>}
                  <p>{t('{count} müsait gece', { count: h.availableNights })}</p>
                  {/* persona y9: the card is the cheapest single night of 30 days, the hotel page the average of the chosen stay */}
                  <p data-testid="plan-night-meaning">{t('Önümüzdeki 30 günün en ucuz tek gecesi. Tarihleri seçince konaklamanın gecelik ortalaması gösterilir.')}</p>
                </>}
                action={<FavouriteHeart hotelId={h.id} favourite={favouriteIds.includes(h.id)} busy={busyIds.includes(h.id)} onToggle={toggleFavourite} />} />
            </li>
        );
        const grid = 'grid grid-cols-1 gap-space-md sm:grid-cols-2 xl:grid-cols-3';
        // PERSONA-FIXES 12.1: a district picked in the city box lists its hotels first (rule of lib/hotel-area.ts, as on /hotels).
        const split = splitByArea(current.items, area);
        if (!split) return <ul className={grid}>{current.items.map(card)}</ul>;
        return (
          <div className="space-y-space-md" data-testid="plan-area-groups">
            {split.inside.length > 0 ? (
              <section aria-labelledby="plan-area-inside" className="space-y-space-md">
                <h3 id="plan-area-inside" className="text-base font-semibold text-on-surface">{areaHeading(split.area, split.inside.length, t)}</h3>
                <ul className={grid}>{split.inside.map(card)}</ul>
              </section>
            ) : (
              <p role="status" className="text-sm text-on-surface-variant">{areaEmptyText(split.area, city, t)}</p>
            )}
            {split.others.length > 0 && (
              <section aria-labelledby="plan-area-others" className="space-y-space-md">
                {split.inside.length > 0 && <h3 id="plan-area-others" className="text-base font-semibold text-on-surface">{othersHeading(city, t)}</h3>}
                <ul className={grid}>{split.others.map(card)}</ul>
              </section>
            )}
          </div>
        );
      })()}
      {hasMore && (
        <div className="text-center">
          <button type="button" onClick={more} disabled={loadingMore}
            className="min-h-11 rounded-lg border border-outline-variant px-5 text-sm font-medium text-primary disabled:opacity-50">
            {loadingMore ? t('Yükleniyor...') : t('Daha fazla otel')}
          </button>
        </div>
      )}
    </div>
  );
}

export default function PlanPage() {
  return <Suspense fallback={null}><PlanResults /></Suspense>;
}
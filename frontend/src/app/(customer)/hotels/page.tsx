'use client';

import { cityCountryLine } from '@/lib/country';
import { Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import type { Hotel } from '@/lib/types';
import { MEAL_PLAN_LABEL } from '@/lib/partner';
import { offerPolicyText } from '@/lib/cancellation';
import type { DiscoverItem } from '@/lib/plan';
import {
  LANDING_EMPTY_TEXT, LANDING_OCCUPANCY_TEXT, cardScoreText, isoDateTr, landingDiscoverQuery, landingFromText, landingMoney, offerBadgeTexts,
  type CheapestOffer,
} from '@/lib/hotels-landing';

import { hotelCoverUrl } from '@/lib/hotel-media';
import { CoverCredit } from '@/components/CoverCredit';
import { PlaceTypeahead } from '@/components/PlaceTypeahead';
import { RecentSearches, useRecentSearches } from '@/components/RecentSearches';
import type { HotelRecent } from '@/lib/recent-searches';
import { FavouriteError, FavouriteHeart, useFavourites } from '@/components/FavouriteHeart';
import { cityOption, fetchCityOptions, resolvePlace } from '@/lib/places';
import type { PlaceOption } from '@/lib/places';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';
import {
  todayIso,
  addDaysIso,
  validateStay,
  stayQueryString,
  parseStayQuery,
  type StayQuery,
  hotelStayApi,
} from '@/lib/hotel-stay';

type CardHotel = Hotel & { fromPrice?: { amount: number; currency: string } | null; cheapestOffer?: CheapestOffer | null };

/** Search state in the URL (SEARCH-DISCOVERY-CONTRACT.md section 14): city + stay keys + minStars. */
function searchUrlQuery(city: string, query: StayQuery, minStars: number | ''): string {
  const p = new URLSearchParams(stayQueryString(query));
  p.set('city', city);
  if (minStars) p.set('minStars', String(minStars));
  return p.toString();
}

function HotelsContent() {
  const uid = useId();
  const router = useRouter();
  const params = useSearchParams();
  const initialCity = params.get('city') ?? '';
  const ranKey = useRef('');
  const { favouriteIds, busyIds, toggle: toggleFavourite, error: favouriteError, clearError: clearFavouriteError } = useFavourites();
  const [hotels, setHotels] = useState<CardHotel[]>([]);
  const [landingTotal, setLandingTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [starFilter, setStarFilter] = useState<number | null>(null);

  // Search form state
  const [formCity, setFormCity] = useState(initialCity);
  const [citySel, setCitySel] = useState<PlaceOption | null>(initialCity ? cityOption(initialCity) : null);
  const [cityError, setCityError] = useState<string | null>(null);
  const [formCheckIn, setFormCheckIn] = useState(() => todayIso());
  const [formCheckOut, setFormCheckOut] = useState(() => addDaysIso(todayIso(), 1));
  const [formRooms, setFormRooms] = useState(1);
  const [formAdults, setFormAdults] = useState(1);
  const [formChildren, setFormChildren] = useState(0);
  const [formChildrenAges, setFormChildrenAges] = useState<number[]>([]);
  const [formMinStars, setFormMinStars] = useState<number | ''>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<CardHotel[]>([]);
  const [searchActive, setSearchActive] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeQuery, setActiveQuery] = useState<StayQuery | null>(null);
  const recent = useRecentSearches('hotel');

  // Load all hotels on mount
  const [loadError, setLoadError] = useState<string | null>(null);
  const fetchHotels = useCallback(() => {
    api.getWithTotal<DiscoverItem>(`/api/hotels/discover?${landingDiscoverQuery()}`)
      .then(res => {
        const items = (res.body?.data ?? []) as unknown as CardHotel[];
        setHotels(items);
        setLandingTotal(res.total ?? items.length);
        setLoadError(null);
      })
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : 'Oteller yuklenemedi'))
      .finally(() => setLoading(false));
  }, []);
  const loadHotels = () => { setLoading(true); fetchHotels(); };
  useEffect(() => { fetchHotels(); }, [fetchHotels]);

  const runRequest = useCallback((cityName: string, query: StayQuery, minStars: number | '') => {
    setSearchLoading(true);
    hotelStayApi.search(query, minStars ? { city: cityName, minStars: Number(minStars) } : { city: cityName })
      .then(res => {
        setSearchResults(res.data);
        setSearchActive(true);
        setActiveQuery(query);
      })
      .catch(e => {
        setSearchError(e instanceof Error ? e.message : 'Arama sirasinda hata olustu.');
      })
      .finally(() => setSearchLoading(false));
  }, []);

  // Run the search from the URL on load, back/forward and after the login return.
  const paramsText = params.toString();
  useEffect(() => {
    const p = new URLSearchParams(paramsText);
    const city = (p.get('city') ?? '').trim();
    const query = parseStayQuery(p);
    if (!city || !query) return;
    const stars = Number(p.get('minStars'));
    const minStars = stars >= 3 && stars <= 5 ? stars : '';
    const key = searchUrlQuery(city, query, minStars);
    if (key === ranKey.current) return;
    ranKey.current = key;
    queueMicrotask(() => {
      setFormCity(city);
      setCitySel(cityOption(city));
      setFormCheckIn(query.checkIn);
      setFormCheckOut(query.checkOut);
      setFormRooms(query.rooms);
      setFormAdults(query.adults);
      setFormChildren(query.childrenAges.length);
      setFormChildrenAges(query.childrenAges);
      setFormMinStars(minStars);
      setFormError(null);
      setSearchError(null);
      const err = validateStay(query);
      if (err) { setFormError(err); return; }
      runRequest(city, query, minStars);
    });
  }, [paramsText, runRequest]);

  const clearSearch = () => {
    ranKey.current = '';
    router.replace('/hotels');
    setSearchActive(false);
    setSearchResults([]);
    setSearchError(null);
    setFormError(null);
    setActiveQuery(null);
  };

  const pickRecent = (e: HotelRecent) => {
    setFormCity(e.city);
    setCitySel(cityOption(e.city));
    setFormCheckIn(e.checkIn);
    setFormCheckOut(e.checkOut);
    setFormRooms(e.rooms);
    setFormAdults(e.adults);
    setFormChildren(e.childrenAges.length);
    setFormChildrenAges(e.childrenAges);
    void doSearch(e);
  };

  const doSearch = async (fromRecent?: HotelRecent) => {
    setFormError(null);
    setSearchError(null);
    setCityError(null);
    const cityPick = fromRecent ? cityOption(fromRecent.city) : await resolvePlace(formCity, citySel, fetchCityOptions);
    if (!cityPick) {
      setCityError('Sehir secin');
      return;
    }
    const cityName = cityPick.value;
    const query: StayQuery = fromRecent
      ? { checkIn: fromRecent.checkIn, checkOut: fromRecent.checkOut, rooms: fromRecent.rooms, adults: fromRecent.adults, childrenAges: fromRecent.childrenAges }
      : {
        checkIn: formCheckIn,
        checkOut: formCheckOut,
        rooms: formRooms,
        adults: formAdults,
        childrenAges: formChildrenAges,
      };
    const err = validateStay(query);
    if (err) {
      setFormError(err);
      return;
    }
    recent.save({ city: cityName, ...query, childrenAges: [...query.childrenAges] });
    ranKey.current = searchUrlQuery(cityName, query, formMinStars);
    router.push(`/hotels?${ranKey.current}`);
    runRequest(cityName, query, formMinStars);
  };

  // Build header label from the validated active query
  const headerLabel = searchActive && activeQuery
    ? `${isoDateTr(activeQuery.checkIn)} - ${isoDateTr(activeQuery.checkOut)} tarih araliginda musait tesis`
    : 'Oteller';

  // Client-side filter on top of whichever list is shown
  const list = searchActive ? searchResults : hotels;
  const filtered = list.filter(h => {
    const matchSearch = !search ||
      h.name?.toLowerCase().includes(search.toLowerCase()) ||
      h.city?.toLowerCase().includes(search.toLowerCase());
    const matchStar = starFilter === null || h.starRating === starFilter;
    return matchSearch && matchStar;
  });

  // Build children age selects - ensure array length matches formChildren
  const displayChildrenAges: number[] = formChildrenAges.slice(0, formChildren);

  const handleChildAgeChange = (idx: number, val: string) => {
    setFormChildrenAges(prev => {
      const next = [...prev];
      next[idx] = parseInt(val, 10) || 0;
      return next;
    });
  };

  const headerCount = searchActive ? `${list.length} Tesis` : loadError ? null : `${landingTotal ?? hotels.length} Tesis`;

  return (
    <div className="space-y-space-md">
      {/* Header */}
      <FavouriteError message={favouriteError} onClose={clearFavouriteError} />
      <div className="flex items-center justify-between gap-space-sm">
        <div className="flex items-center gap-space-xs min-w-0">
          <h2 className="text-xl font-semibold text-on-surface tracking-tight">{headerLabel}</h2>
          {headerCount && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-container-high text-primary text-xs font-semibold">
              {headerCount}
            </span>
          )}
        </div>
      </div>

      {/* Search Form */}
      <div className="bg-surface-container-low p-4 rounded-xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <PlaceTypeahead label="Sehir" text={formCity} onTextChange={setFormCity} onSelect={setCitySel} fetchOptions={fetchCityOptions}
            placeholder="Sehir girin" error={cityError}
            labelClassName="text-xs text-on-surface-variant mb-1 block"
            inputClassName="w-full bg-surface-container-lowest text-on-surface placeholder:text-outline px-3 py-2 rounded-lg text-sm outline-none shadow-sm focus:bg-surface-container-low transition-all" />
          <div>
            <label htmlFor={`${uid}-ci`} className="text-xs text-on-surface-variant mb-1 block">Giris</label>
            <input type="date" id={`${uid}-ci`} value={formCheckIn} onChange={e => setFormCheckIn(e.target.value)}
              className="w-full bg-surface-container-lowest text-on-surface px-3 py-2 rounded-lg text-sm outline-none shadow-sm focus:bg-surface-container-low transition-all" />
          </div>
          <div>
            <label htmlFor={`${uid}-co`} className="text-xs text-on-surface-variant mb-1 block">Cikis</label>
            <input type="date" id={`${uid}-co`} value={formCheckOut} onChange={e => setFormCheckOut(e.target.value)}
              className="w-full bg-surface-container-lowest text-on-surface px-3 py-2 rounded-lg text-sm outline-none shadow-sm focus:bg-surface-container-low transition-all" />
          </div>
          <div>
            <label htmlFor={`${uid}-st`} className="text-xs text-on-surface-variant mb-1 block">Yildiz (minimum)</label>
            <select id={`${uid}-st`} value={formMinStars} onChange={e => setFormMinStars(e.target.value === '' ? '' : Number(e.target.value))}
              className="w-full bg-surface-container-lowest text-on-surface px-3 py-2 rounded-lg text-sm outline-none shadow-sm focus:bg-surface-container-low transition-all">
              <option value="">Tumu</option>
              <option value="3">3+</option>
              <option value="4">4+</option>
              <option value="5">5</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${uid}-rm`} className="text-xs text-on-surface-variant mb-1 block">Oda</label>
            <input type="number" min={1} max={10} id={`${uid}-rm`} value={formRooms} onChange={e => setFormRooms(Number(e.target.value))}
              className="w-full bg-surface-container-lowest text-on-surface px-3 py-2 rounded-lg text-sm outline-none shadow-sm focus:bg-surface-container-low transition-all" />
          </div>
          <div>
            <label htmlFor={`${uid}-ad`} className="text-xs text-on-surface-variant mb-1 block">Yetiskin</label>
            <input type="number" min={1} max={20} id={`${uid}-ad`} value={formAdults} onChange={e => setFormAdults(Number(e.target.value))}
              className="w-full bg-surface-container-lowest text-on-surface px-3 py-2 rounded-lg text-sm outline-none shadow-sm focus:bg-surface-container-low transition-all" />
          </div>
          <div>
            <label htmlFor={`${uid}-ch`} className="text-xs text-on-surface-variant mb-1 block">Cocuk</label>
            <input type="number" min={0} max={10} id={`${uid}-ch`} value={formChildren} onChange={e => setFormChildren(Number(e.target.value))}
              className="w-full bg-surface-container-lowest text-on-surface px-3 py-2 rounded-lg text-sm outline-none shadow-sm focus:bg-surface-container-low transition-all" />
          </div>
          <div className="flex items-end">
            <button onClick={() => void doSearch()} disabled={searchLoading}
              className="w-full px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-medium shadow-sm hover:bg-primary-container active:scale-95 transition-all flex items-center justify-center gap-1 disabled:opacity-50">
              {searchLoading ? (
                <span className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
              ) : (
                <span className="material-symbols-outlined text-[18px]">search</span>
              )}
              <span>{searchLoading ? 'Aranıyor...' : 'Ara'}</span>
            </button>
          </div>
        </div>

        {/* Children age selects */}
        {formChildren > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {displayChildrenAges.map((age, idx) => (
              <div key={idx} className="flex items-center gap-1">
                <span className="text-xs text-on-surface-variant">Cocuk {idx + 1}:</span>
                <select aria-label={`Cocuk ${idx + 1} yas`} value={age} onChange={e => handleChildAgeChange(idx, e.target.value)}
                  className="bg-surface-container-lowest text-on-surface px-2 py-1 rounded-lg text-sm outline-none shadow-sm focus:bg-surface-container-low transition-all">
                  {Array.from({ length: 18 }, (_, i) => (
                    <option key={i} value={i}>{i} yas</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        )}

        {/* Form error */}
        {formError && (
          <div className="mt-3 p-3 rounded-lg bg-error-container/20 text-error text-sm">
            {formError}
          </div>
        )}

        {/* Search error */}
        {searchError && (
          <div className="mt-3 p-3 rounded-lg bg-error-container/20 text-error text-sm">
            {searchError}
          </div>
        )}

        {/* Clear button */}
        {searchActive && (
          <button onClick={clearSearch}
            className="mt-3 text-sm text-on-surface-variant underline hover:text-on-surface transition-colors">
            Tarih filtresini temizle
          </button>
        )}
      </div>

      <RecentSearches kind="hotel" items={recent.items} onPick={pickRecent} onClear={recent.clear} />

      {/* Search */}
      <div className="relative w-full">
        <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px] pointer-events-none">search</span>
        <input aria-label="Otel adi veya sehir ara" value={search} onChange={e => setSearch(e.target.value)}
          className="w-full bg-surface-container-lowest text-on-surface placeholder:text-outline pl-10 pr-10 py-2.5 rounded-xl text-sm outline-none shadow-sm focus:bg-surface-container-low transition-all"
          placeholder="Otel adi veya sehir ara..." />
      </div>

      {/* Star Filters */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <span className="text-xs text-on-surface-variant whitespace-nowrap">Yildiz:</span>
        {[5, 4, 3].map(star => (
          <button key={star} onClick={() => setStarFilter(starFilter === star ? null : star)}
            className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
              starFilter === star
                ? 'bg-primary-container text-on-primary-container'
                : 'bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container shadow-sm'
            }`}>
            {'★'.repeat(star)} {star} Yildiz
          </button>
        ))}
        <button onClick={() => setStarFilter(null)}
          className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
            starFilter === null
              ? 'bg-primary text-on-primary'
              : 'bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container shadow-sm'
          }`}>
          Tumu
        </button>
      </div>

      {/* Hotel Cards */}
      {searchActive && searchLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden animate-pulse">
              <div className="h-48 bg-surface-container" />
              <div className="p-4 space-y-2">
                <div className="h-5 bg-surface-container rounded w-2/3" />
                <div className="h-4 bg-surface-container rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden animate-pulse">
              <div className="h-48 bg-surface-container" />
              <div className="p-4 space-y-2">
                <div className="h-5 bg-surface-container rounded w-2/3" />
                <div className="h-4 bg-surface-container rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : !searchActive && loadError ? (
        <div className="text-center py-12" data-testid="load-error">
          <span className="material-symbols-outlined text-error text-5xl mb-3 block">error</span>
          <p className="text-error text-sm mb-3">{loadError}</p>
          <button onClick={loadHotels} className="px-4 py-2 rounded-full bg-primary text-on-primary text-sm font-medium">Tekrar dene</button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12">
          <span className="material-symbols-outlined text-outline text-5xl mb-3 block">hotel</span>
          <p className="text-on-surface-variant text-sm">{searchActive || search || starFilter !== null ? 'Otel bulunamadi' : LANDING_EMPTY_TEXT}</p>
        </div>
      ) : (
        <div className="space-y-space-md">
          {filtered.map(hotel => {
            const query = activeQuery ?? {
              checkIn: formCheckIn,
              checkOut: formCheckOut,
              rooms: formRooms,
              adults: formAdults,
              childrenAges: formChildrenAges,
            };
            const href = `/hotels/${hotel.id}?${stayQueryString(query)}`;
            return (
              <div key={hotel.id} className="relative">
              <FavouriteHeart hotelId={hotel.id} favourite={favouriteIds.includes(hotel.id)} busy={busyIds.includes(hotel.id)} onToggle={toggleFavourite} className="absolute right-3 top-3 z-10" />
              <Link href={href} passHref>
                <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden hover:shadow-md transition-shadow cursor-pointer">
                  {/* Hotel Image */}
                  <div className="relative h-48 bg-surface-container overflow-hidden">
                    {hotelCoverUrl(API_BASE, hotel) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={hotelCoverUrl(API_BASE, hotel) as string} alt={hotel.name} className="w-full h-full object-cover" loading="lazy" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-surface-container-high">
                        <span className="material-symbols-outlined text-outline text-6xl">hotel</span>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

                    {/* Badges */}
                    <div className="absolute top-3 left-3 flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold px-2 py-1 rounded-full bg-surface-container-lowest/90 text-on-surface flex items-center gap-0.5">
                        ★ {hotel.starRating}
                      </span>
                      {cardScoreText(hotel.averageScore, hotel.reviewCount) && (
                        <span className="text-[10px] font-semibold px-2 py-1 rounded-full bg-surface-container-lowest/90 text-on-surface">
                          {cardScoreText(hotel.averageScore, hotel.reviewCount)}
                        </span>
                      )}
                    </div>

                    {/* Hotel name overlay */}
                    <div className="absolute bottom-3 left-3 right-3">
                      <h3 className="text-lg font-bold text-white">{hotel.name}</h3>
                      <div className="flex items-center gap-1 text-white/80 text-xs">
                        <span className="material-symbols-outlined text-[14px]">location_on</span>
                        <span>{cityCountryLine(hotel.city, hotel.country)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Hotel Details */}
                  {hotelCoverUrl(API_BASE, hotel) && <CoverCredit credit={hotel.coverCredit} className="px-4 pt-2" />}
                  <div className="p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        {!searchActive && landingFromText(hotel.fromPrice) && (
                          <>
                            <p className="text-sm font-medium text-primary">{landingFromText(hotel.fromPrice)}</p>
                            <p className="text-xs text-on-surface-variant">{LANDING_OCCUPANCY_TEXT}</p>
                          </>
                        )}
                        {searchActive && hotel.cheapestOffer && activeQuery && (() => {
                          const b = offerBadgeTexts(hotel.cheapestOffer, activeQuery.checkIn, MEAL_PLAN_LABEL, offerPolicyText);
                          return (
                            <div className="mb-1">
                              <p className="text-sm text-on-surface">{hotel.cheapestOffer.nights} gece, toplam <span className="font-bold">{landingMoney(hotel.cheapestOffer.totalAmount, hotel.cheapestOffer.currency)}</span></p>
                              <p className="text-xs text-on-surface-variant">{[b.meal, b.policy].filter(Boolean).join(' · ')}</p>
                            </div>
                          );
                        })()}
                        <p className="text-xs text-on-surface-variant">Musaitlik ve fiyatlari gor</p>
                      </div>
                      <span className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-medium shadow-sm flex items-center gap-1">
                        Detaylar <span className="material-symbols-outlined text-[14px]">chevron_right</span>
                      </span>
                    </div>
                  </div>
                </div>
              </Link>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function HotelsPage() {
  return <Suspense fallback={null}><HotelsContent /></Suspense>;
}

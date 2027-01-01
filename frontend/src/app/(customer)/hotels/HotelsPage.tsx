'use client';

import { HotelPriceAlert } from '@/components/hotel/HotelPriceAlert';
import { FormError } from '@/lib/form-errors';
import { perPersonText } from '@/lib/per-person';
import { resizeParty, splitAges } from '@/lib/party-text';
import { listRoomsEmptyText, moreRoomsOf, nightlyForText, planRoomsEmptyButton, roomsForParty } from '@/lib/rooms';
import { DateField } from '@/components/calendar/DateField';

import { cityCountryLine } from '@/lib/country';
import { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import type { Hotel } from '@/lib/types';
import { MEAL_PLAN_LABEL } from '@/lib/partner';
import { offerPolicyText } from '@/lib/cancellation';
import type { DiscoverItem } from '@/lib/plan';
import {
  isoDateTr, landingDiscoverQuery, landingMoney, landingNightlyMeaning,
  type CheapestOffer,
} from '@/lib/hotels-landing';

import { applyHotelFilters, decodeHotelFilters, encodeHotelFilters, hasHotelFilters, type HotelFilters } from '@/lib/hotel-filters';
import { AmenityEmpty, AmenityFilterButton } from '@/components/AmenityFilter';
import { amenityParam, parseAmenityParam } from '@/lib/hotel-amenities';
import { hotelLoosenSteps } from '@/lib/hotel-empty';
import { AmenityLoosen, LoosenButtons } from '@/components/hotel/HotelLoosen';
import { useT } from '@/lib/i18n-context';
import { HotelFilterBar } from '@/components/HotelFilterBar';
import { hotelCoverUrl } from '@/lib/hotel-media';
import { HotelPhotoCard } from '@/components/hotel/HotelPhotoCard';
import { PlaceTypeahead } from '@/components/PlaceTypeahead';
import { RecentSearches, useRecentSearches } from '@/components/RecentSearches';
import type { HotelRecent } from '@/lib/recent-searches';
import { FavouriteError, FavouriteHeart, useFavourites } from '@/components/FavouriteHeart';
import { cityOption, fetchCityOptions, resolvePlace } from '@/lib/places';
import { useHotelPlaces } from '@/lib/use-hotel-places';
import { citySuggestions } from '@/lib/city-suggestions';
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
import { hotelErrorText } from '@/lib/hotel-errors';
import { areaEmptyText, areaHeading, areaOf, othersHeading, splitByArea } from '@/lib/hotel-area';
import { urlParty, urlSearchTarget } from '@/lib/hotel-url-search';
import { hasPrefill, hotelPrefill, istanbulToday, tripAgesOfHotel } from '@/lib/trip-context';
import { saveTrip, useTripPrefill } from '@/lib/use-trip-context';
import { TripPrefillHint } from '@/components/TripPrefillHint';
import { missingLine, nightlyOf, pinPoint } from '@/lib/hotel-map';
import { ResultsMap, type WebMapHotel } from '@/components/map';
import { ViewSwitch, type ResultsView } from '@/components/map/ViewSwitch';
import { scrollBehavior, useIsDesktop } from '@/components/map/useMapScheme';
import { GroupLimitLink } from '@/components/group/GroupLimitLink';
import { FilterFold, SEARCH_BUTTON, SEARCH_FIELD, SEARCH_LABEL, SearchSummaryButton, useSearchFold } from '@/components/search/SearchFold';

type CardHotel = Hotel & { fromPrice?: { amount: number; currency: string } | null; cheapestOffer?: CheapestOffer | null };

/** Search state in the URL (SEARCH-DISCOVERY-CONTRACT.md section 14): city + stay keys. */
/** Rooms of a link without a `rooms` parameter: the party default (PERSONA-FIXES 13.5). */
function linkRooms(p: URLSearchParams): { rooms?: number } {
  const party = urlParty(p);
  return party.rooms === undefined && party.adults ? { rooms: roomsForParty(party.adults, party.childrenAges?.length ?? 0) } : {};
}

function searchUrlQuery(city: string, query: StayQuery): string {
  const p = new URLSearchParams(stayQueryString(query));
  p.set('city', city);
  return p.toString();
}

function HotelsContent() {
  const uid = useId();
  const router = useRouter();
  const params = useSearchParams();
  const { t, locale } = useT();
  const hotelPlaces = useHotelPlaces();
  const fmtIso = (iso: string) => (locale === 'tr-TR' ? isoDateTr(iso) : new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { timeZone: 'Europe/Istanbul' }));
  const initialCity = params.get('city') ?? '';
  const ranKey = useRef('');
  const { favouriteIds, busyIds, toggle: toggleFavourite, error: favouriteError, clearError: clearFavouriteError } = useFavourites();
  const [hotels, setHotels] = useState<CardHotel[]>([]);
  const [landingTotal, setLandingTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Search form state
  const [formCity, setFormCity] = useState(initialCity);
  const [citySel, setCitySel] = useState<PlaceOption | null>(initialCity ? cityOption(initialCity) : null);
  const [cityError, setCityError] = useState<string | null>(null);
  const [formCheckIn, setFormCheckIn] = useState(() => todayIso());
  const [formCheckOut, setFormCheckOut] = useState(() => addDaysIso(todayIso(), 1));
  const [formRooms, setFormRooms] = useState(1);
  const [formAdults, setFormAdults] = useState(1);
  const [formChildrenAges, setFormChildrenAges] = useState<number[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  // i5: every refused search counts, so the same message twice is announced and focused twice (FormError)
  const [failedSearches, setFailedSearches] = useState(0);
  const searchFormRef = useRef<HTMLDivElement>(null);
  const [searchResults, setSearchResults] = useState<CardHotel[]>([]);
  const [searchActive, setSearchActive] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeQuery, setActiveQuery] = useState<StayQuery | null>(null);
  const recent = useRecentSearches('hotel');
  // Harita (HOTEL-MAP-CONTRACT 4): default Liste; selection and the list card's hover/focus highlight.
  const [view, setView] = useState<ResultsView>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const desktop = useIsDesktop();

  // Load all hotels on mount
  const [loadError, setLoadError] = useState<string | null>(null);
  // D123 5.4: amenities live in the address (unknown codes dropped); the server returns only hotels with all of them.
  const amenityKey = amenityParam(parseAmenityParam(params.getAll('amenities')));
  const amenities = useMemo(() => parseAmenityParam(amenityKey), [amenityKey]);
  const fetchHotels = useCallback(() => {
    api.getWithTotal<DiscoverItem>(`/api/hotels/discover?${landingDiscoverQuery(formAdults, formChildrenAges)}${amenityKey ? `&amenities=${encodeURIComponent(amenityKey)}` : ''}`)
      .then(res => {
        const items = (res.body?.data ?? []) as unknown as CardHotel[];
        setHotels(items);
        setLandingTotal(res.total ?? items.length);
        setLoadError(null);
      })
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : t('Oteller yüklenemedi')))
      .finally(() => setLoading(false));
  }, [amenityKey, t, formAdults, formChildrenAges]);
  const loadHotels = () => { setLoading(true); fetchHotels(); };
  useEffect(() => { fetchHotels(); }, [fetchHotels]);

  const runRequest = useCallback((cityName: string, query: StayQuery, codes: string[] = []) => {
    saveTrip({ city: cityName, start: query.checkIn, end: query.checkOut, adults: query.adults, ...tripAgesOfHotel(query.childrenAges) }, 'HOTEL');
    setSearchLoading(true);
    hotelStayApi.search(query, { city: cityName, amenities: codes })
      .then(res => {
        setSearchResults(res.data);
        setSearchActive(true);
        setActiveQuery(query);
        // i5-3: the focus goes to the result heading, not back to the body
        setTimeout(() => document.getElementById(`${uid}-results`)?.focus(), 0);
      })
      .catch(e => {
        setSearchError(hotelErrorText(e, t('Arama sırasında hata oluştu.'), t));
      })
      .finally(() => setSearchLoading(false));
  }, [t]);

  // Run the search from the URL on load, back/forward and after the login return.
  const paramsText = params.toString();
  // Trip context (TRIP-CONTEXT-CONTRACT 3): only without a city in the URL; never searches by itself.
  const trip = useTripPrefill(!params.get('city'), async ctx => {
    const p = hotelPrefill(ctx, istanbulToday(), 20);
    if (!hasPrefill(p)) return null;
    return () => {
      if (p.city) { setFormCity(p.city); setCitySel(cityOption(p.city)); }
      if (p.checkIn && p.checkOut) { setFormCheckIn(p.checkIn); setFormCheckOut(p.checkOut); }
      if (p.adults) setFormAdults(p.adults);
      if (p.childrenAges) { setFormChildrenAges(p.childrenAges); }
    };
  });
  const touch = trip.touch;
  const clearTrip = () => {
    touch();
    setFormCity(''); setCitySel(null);
    setFormCheckIn(todayIso()); setFormCheckOut(addDaysIso(todayIso(), 1));
    setFormRooms(1); setFormAdults(1); setFormChildrenAges([]);
  };
  // Sort and filters live in the URL next to the search (section 28); they are not part of ranKey, so no new request.
  const filters = useMemo(() => decodeHotelFilters(new URLSearchParams(paramsText)), [paramsText]);
  const setFilters = (next: HotelFilters) =>
    router.replace(`/hotels?${encodeHotelFilters(new URLSearchParams(paramsText), next)}`, { scroll: false });
  const setAmenities = (codes: string[]) => {
    const next = new URLSearchParams(paramsText);
    if (amenityParam(codes)) next.set('amenities', amenityParam(codes)); else next.delete('amenities');
    router.replace(`/hotels?${next.toString()}`, { scroll: false });
  };
  useEffect(() => {
    const p = new URLSearchParams(paramsText);
    const today = todayIso();
    // PERSONA-FIXES 9.2: a link with a check-in but no check-out asks for it instead of searching other dates
    const linkIn = p.get('checkIn');
    if (p.get('city') && linkIn && !p.get('checkOut') && /^\d{4}-\d{2}-\d{2}$/.test(linkIn)) {
      const city = p.get('city') as string;
      queueMicrotask(() => {
        setFormCity(city); setCitySel(cityOption(city));
        setFormCheckIn(linkIn); setFormCheckOut('');
        const party = urlParty(p);
        setFormRooms(party.rooms ?? roomsForParty(party.adults ?? 1, party.childrenAges?.length ?? 0));
        if (party.adults) setFormAdults(party.adults);
        if (party.childrenAges) { setFormChildrenAges(party.childrenAges); }
        // i4-cift: no red error before the customer had a chance; the empty Çıkış field asks, the search says it
      });
      return;
    }
    const target = urlSearchTarget(p.get('city'), parseStayQuery(p), { checkIn: today, checkOut: addDaysIso(today, 1), ...urlParty(p), ...linkRooms(p) });
    if (!target) return;
    const { city, query } = target;
    const key = `${searchUrlQuery(city, query)}|${amenityParam(parseAmenityParam(p.getAll('amenities')))}`;
    if (key === ranKey.current) return;
    ranKey.current = key;
    queueMicrotask(() => {
      setFormCity(city);
      setCitySel(cityOption(city));
      setFormCheckIn(query.checkIn);
      setFormCheckOut(query.checkOut);
      setFormRooms(query.rooms);
      setFormAdults(query.adults);
      setFormChildrenAges(query.childrenAges);
      setFormError(null);
      setSearchError(null);
      const err = validateStay(query, undefined, t);
      if (err) { setFormError(err); setFailedSearches(n => n + 1); return; }
      runRequest(city, query, parseAmenityParam(p.getAll('amenities')));
    });
  }, [paramsText, runRequest, t]);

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
    touch();
    setFormCity(e.city);
    setCitySel(cityOption(e.city));
    setFormCheckIn(e.checkIn);
    setFormCheckOut(e.checkOut);
    setFormRooms(e.rooms);
    setFormAdults(e.adults);
    setFormChildrenAges(e.childrenAges);
    void doSearch(e);
  };

  const doSearch = async (fromRecent?: HotelRecent) => {
    setFormError(null);
    setSearchError(null);
    setCityError(null);
    const cityPick = fromRecent ? cityOption(fromRecent.city) : await resolvePlace(formCity, citySel, fetchCityOptions);
    if (!cityPick) {
      setCityError(t('Şehir seçin'));
      setFailedSearches(n => n + 1);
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
    const err = validateStay(query, undefined, t);
    if (err) {
      setFormError(err);
      setFailedSearches(n => n + 1);
      return;
    }
    recent.save({ city: cityName, ...query, childrenAges: [...query.childrenAges] });
    const baseQuery = searchUrlQuery(cityName, query);
    ranKey.current = `${baseQuery}|${amenityKey}`;
    // PERSONA-FIXES 9.6: a district row ("Kaş (Antalya)") keeps its district in the URL, its hotels come first
    const areaParams = new URLSearchParams(baseQuery);
    if (amenityKey) areaParams.set('amenities', amenityKey);
    const pickedArea = fromRecent ? null : areaOf(cityPick);
    if (pickedArea) areaParams.set('area', pickedArea);
    router.push(`/hotels?${encodeHotelFilters(areaParams, filters)}`);
    runRequest(cityName, query, amenities);
    searchFold.fold();
  };

  // Phones (hog 31.12): the search in the address as one line, read at the first render so nothing jumps.
  const urlSummary = useMemo(() => {
    const p = new URLSearchParams(paramsText);
    const linkIn = p.get('checkIn');
    if (!p.get('city') || (linkIn && !p.get('checkOut'))) return null;
    const today = todayIso();
    const target = urlSearchTarget(p.get('city'), parseStayQuery(p), { checkIn: today, checkOut: addDaysIso(today, 1), ...urlParty(p), ...linkRooms(p) });
    if (!target) return null;
    const people = target.query.adults + target.query.childrenAges.length;
    return `${target.city} · ${fmtIso(target.query.checkIn)} - ${fmtIso(target.query.checkOut)} · ${t('{count} kişi', { count: people })}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsText, locale]);
  const searchFold = useSearchFold(urlSummary, `${uid}-results`, `${uid}-form`);

  // Build header label from the validated active query
  const headerLabel = searchActive && activeQuery
    ? t('{start} - {end} tarih aralığında müsait tesis', { start: fmtIso(activeQuery.checkIn), end: fmtIso(activeQuery.checkOut) })
    : t('Oteller');

  // Client-side filter on top of whichever list is shown
  const list = searchActive ? searchResults : hotels;
  const named = useMemo(() => list.filter(h => !search ||
    h.name?.toLowerCase().includes(search.toLowerCase()) ||
    h.city?.toLowerCase().includes(search.toLowerCase())), [list, search]);
  const filtered = useMemo(() => applyHotelFilters(named, filters), [named, filters]);
  // i3: which filter to loosen when nothing is left, with true counts
  const loosen = useMemo(() => (filtered.length === 0 && list.length > 0 ? hotelLoosenSteps(list, search, filters, applyHotelFilters,
    (rows, q) => rows.filter(h => !q || h.name?.toLowerCase().includes(q.toLowerCase()) || h.city?.toLowerCase().includes(q.toLowerCase())), t) : []),
  [filtered.length, list, search, filters, t]);
  const countWithout = (codes: string[]) => searchActive && activeQuery
    ? hotelStayApi.search(activeQuery, { city: new URLSearchParams(paramsText).get('city') ?? '', amenities: codes }).then(res => res.data.length)
    : api.getWithTotal<DiscoverItem>(`/api/hotels/discover?${landingDiscoverQuery()}${codes.length ? `&amenities=${encodeURIComponent(amenityParam(codes))}` : ''}`).then(res => res.total ?? (res.body?.data ?? []).length);
  const areaParam = new URLSearchParams(paramsText).get('area');
  const areaSplit = useMemo(() => (searchActive ? splitByArea(filtered, areaParam) : null), [searchActive, filtered, areaParam]);
  const shownList = areaSplit ? [...areaSplit.inside, ...areaSplit.others] : filtered;
  const areaCity = new URLSearchParams(paramsText).get('city') ?? '';
  // PERSONA-FIXES 13.5: one room more can help while more than two people share a room
  const moreRooms = searchActive && activeQuery ? moreRoomsOf(activeQuery.rooms, activeQuery.adults, activeQuery.childrenAges.length) : null;

  // Map pins of the shown results; prices only for a dated search (undated: plain pins).
  const mapHotels = useMemo<WebMapHotel[]>(() => filtered.flatMap(h => {
    const point = pinPoint(h);
    if (!point) return [];
    const dated = searchActive && activeQuery;
    return [{
      id: h.id, name: h.name, town: cityCountryLine(h.city, h.country),
      href: dated ? `/hotels/${h.id}?${stayQueryString(dated)}` : `/hotels/${h.id}`,
      coverUrl: hotelCoverUrl(API_BASE, h), coverCredit: h.coverCredit, averageScore: h.averageScore, reviewCount: h.reviewCount,
      nightly: dated ? nightlyOf(h.cheapestOffer) : null, rooms: dated ? dated.rooms : undefined, fromPrice: dated ? null : h.fromPrice ?? null, point,
    }];
  }), [filtered, searchActive, activeQuery]);
  const resultsReady = !(searchActive ? searchLoading : loading) && !(!searchActive && loadError);
  const canMap = resultsReady && mapHotels.length > 0;
  const mapOn = canMap && view === 'map';
  const missing = canMap ? missingLine(filtered.length, mapHotels.length, t) : null;
  const selectPin = (id: string | null) => {
    setSelectedId(id);
    if (id && desktop) document.getElementById(`hotel-card-${id}`)?.scrollIntoView({ behavior: scrollBehavior(), block: 'nearest' });
  };

  // i2: children (2-17) and babies (0-1) asked apart, one childrenAges list sent as before (the hotel counts every entry)
  const formKids = splitAges(formChildrenAges).childAges.length;
  const formBabies = splitAges(formChildrenAges).infants;

  const handleChildAgeChange = (idx: number, val: string) => {
    setFormChildrenAges(prev => {
      const next = [...prev];
      next[idx] = parseInt(val, 10) || 0;
      return next;
    });
  };

  const headerCount = searchActive ? t('{count} Tesis', { count: list.length }) : loadError ? null : t('{count} Tesis', { count: landingTotal ?? hotels.length });
  const activeFilters = (search ? 1 : 0) + amenities.length + filters.stars.length + (filters.score4 ? 1 : 0) + (filters.free ? 1 : 0) + (filters.breakfast ? 1 : 0);

  return (
    <div className="space-y-space-md">
      {/* Header */}
      <FavouriteError message={favouriteError} onClose={clearFavouriteError} />
      <div className="flex flex-col items-start gap-space-xs sm:flex-row sm:items-center sm:justify-between sm:gap-space-sm">
        <div className="flex flex-col items-start gap-space-xs min-w-0 sm:flex-row sm:items-center">
          <h1 id={`${uid}-results`} tabIndex={-1} className="text-xl font-semibold text-on-surface tracking-tight outline-none">{headerLabel}</h1>
          {headerCount && (
            <span className="inline-flex shrink-0 items-center whitespace-nowrap px-2 py-0.5 rounded-full bg-surface-container-high text-primary-pressed text-xs font-semibold">
              {headerCount}
            </span>
          )}
        </div>
      </div>

      {/* D130: price alert for the city search that is shown (dates, party, rooms) */}
      {searchActive && activeQuery && (areaCity || formCity) && (
        <HotelPriceAlert stay={{ city: areaCity || formCity, checkIn: activeQuery.checkIn, checkOut: activeQuery.checkOut,
          adults: activeQuery.adults, rooms: activeQuery.rooms, childrenAges: activeQuery.childrenAges }} />
      )}
      {/* Phones with a search in the address: one summary line instead of the open form */}
      <SearchSummaryButton summary={urlSummary} folded={searchFold.folded} onExpand={searchFold.expand} controls={`${uid}-form`} />

      {/* Search Form */}
      <div id={`${uid}-form`} ref={searchFormRef} className={`bg-surface-container-low p-4 rounded-xl ${searchFold.folded ? 'hidden lg:block' : ''}`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
          onChangeCapture={e => { if (!(e.target as HTMLElement).closest('[role="dialog"]')) touch(); }}>
          <div className="sm:col-span-2">
          <PlaceTypeahead label={t('Şehir')} text={formCity} onTextChange={v => { touch(); setFormCity(v); setCityError(null); }} onSelect={setCitySel} fetchOptions={fetchCityOptions}
            suggestions={citySuggestions(recent.items.map(r => r.city), hotelPlaces)}
            placeholder={t('Şehir girin')} error={cityError}
            labelClassName={SEARCH_LABEL}
            inputClassName={SEARCH_FIELD} />
          </div>
          <div>
            <DateField kind="travel" label={t('Giriş')} id={`${uid}-ci`} value={formCheckIn} onChange={d => { touch(); setFormCheckIn(d); if (formCheckOut && d && formCheckOut <= d) setFormCheckOut(addDaysIso(d, 1)); }} />
          </div>
          <div>
            <DateField kind="travel" label={t('Çıkış')} id={`${uid}-co`} value={formCheckOut} onChange={d => { touch(); setFormCheckOut(d); if (d) setFormError(null); }} min={formCheckIn || undefined} />
          </div>
          <div>
            <label htmlFor={`${uid}-rm`} className={SEARCH_LABEL}>{t('Oda')}</label>
            <input type="number" min={1} max={10} id={`${uid}-rm`} value={formRooms} onChange={e => { const n = Number(e.target.value); setFormRooms(n); if (n > formAdults) setFormAdults(Math.min(20, n)); }}
              className={SEARCH_FIELD} />
            {formRooms >= 10 && <GroupLimitLink />}
          </div>
          <div>
            <label htmlFor={`${uid}-ad`} className={SEARCH_LABEL}>{t('Yetişkin')}</label>
            <input type="number" min={1} max={20} id={`${uid}-ad`} value={formAdults} onChange={e => { const n = Number(e.target.value); setFormAdults(n); if (n >= 1 && formRooms > n) setFormRooms(n); }}
              className={SEARCH_FIELD} />
          </div>
          <div>
            <label htmlFor={`${uid}-ch`} className={SEARCH_LABEL}>{t('Çocuk (2-17)')}</label>
            <input type="number" min={0} max={10} id={`${uid}-ch`} value={formKids} onChange={e => setFormChildrenAges(a => resizeParty(a, Number(e.target.value), splitAges(a).infants))}
              className={SEARCH_FIELD} />
          </div>
          <div>
            <label htmlFor={`${uid}-bb`} className={SEARCH_LABEL}>{t('Bebek (0-1)')}</label>
            <input type="number" min={0} max={10} id={`${uid}-bb`} value={formBabies} onChange={e => setFormChildrenAges(a => resizeParty(a, splitAges(a).childAges.length, Number(e.target.value)))}
              className={SEARCH_FIELD} />
          </div>
          {trip.filled && <TripPrefillHint onClear={clearTrip} className="sm:col-span-2 lg:col-span-4" />}
          <div className="flex items-end">
            <button onClick={() => void doSearch()} disabled={searchLoading} className={SEARCH_BUTTON}>
              {searchLoading ? (
                <span aria-hidden="true" className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
              ) : (
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">search</span>
              )}
              <span>{searchLoading ? t('Aranıyor...') : t('Ara')}</span>
            </button>
          </div>
        </div>

        {/* Children age selects */}
        {formChildrenAges.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {formChildrenAges.map((age, idx) => {
              const baby = age <= 1;
              const n = baby ? idx + 1 - formKids : idx + 1;
              return (
              <div key={idx} className="flex items-center gap-1">
                <span className="text-xs text-on-surface-variant">{baby ? t('Bebek {index}:', { index: n }) : t('Çocuk {index}:', { index: n })}</span>
                <select aria-label={baby ? t('Bebek {index} yaş', { index: n }) : t('Çocuk {index} yaş', { index: n })} value={age} onChange={e => handleChildAgeChange(idx, e.target.value)}
                  className="min-h-11 rounded-lg border border-outline-variant bg-surface-container-lowest px-2 text-sm text-on-surface outline-none focus:border-primary">
                  {(baby ? [0, 1] : Array.from({ length: 16 }, (_, i) => i + 2)).map(i => (
                    <option key={i} value={i}>{t('{count} yaş', { count: i })}</option>
                  ))}
                </select>
              </div>
              );
            })}
          </div>
        )}

        {/* Form error */}
        <FormError message={formError ?? cityError} attempt={failedSearches} scope={searchFormRef}
          className="mt-3 block p-3 rounded-lg bg-error-container/20 text-error text-sm" />

        {/* Search error */}
        {searchError && (
          <div className="mt-3 p-3 rounded-lg bg-error-container/20 text-error text-sm">
            {searchError}
          </div>
        )}

        {/* Clear button */}
        {searchActive && (
          <button onClick={clearSearch}
            className="mt-3 min-h-11 px-1 text-sm text-on-surface-variant underline hover:text-on-surface transition-colors">
            {t('Tarih filtresini temizle')}
          </button>
        )}
      </div>

      <div className={searchFold.folded ? 'hidden lg:block' : ''}>
        <RecentSearches kind="hotel" items={recent.items} onPick={pickRecent} onClear={recent.clear} />
      </div>

      {/* Phones: name search, amenities and sort/filters behind one button (desktop: always open) */}
      <FilterFold activeCount={activeFilters}>
      <div className="space-y-space-md">
      {/* Search */}
      <div className="relative w-full">
        <span aria-hidden="true" className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px] pointer-events-none">search</span>
        <input aria-label={t('Otel adı veya şehir ara')} value={search} onChange={e => setSearch(e.target.value)}
          className="w-full bg-surface-container-lowest text-on-surface placeholder:text-outline min-h-11 pl-10 pr-10 py-2.5 rounded-xl text-sm outline-none shadow-sm focus:bg-surface-container-low transition-all"
          placeholder={t('Otel adı veya şehir ara...')} />
      </div>

      {/* Amenity filter sheet (D123 5.4): asks the server again, so the counts below follow it */}
      {!(searchActive ? searchLoading : loading) && !(!searchActive && loadError) && (list.length > 0 || amenities.length > 0) && (
        <div><AmenityFilterButton value={amenities} onChange={setAmenities} /></div>
      )}

      {/* Sort and filter bar (section 28): landing list and dated results */}
      {!(searchActive ? searchLoading : loading) && !(!searchActive && loadError) && list.length > 0 && (
        <HotelFilterBar value={filters} onChange={setFilters} hotels={named} shown={filtered.length}
          total={!searchActive && !search ? landingTotal ?? undefined : undefined} />
      )}
      </div>
      </FilterFold>

      {/* Liste | Harita (HOTEL-MAP-CONTRACT 4): only when a shown result can be pinned */}
      {canMap && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <ViewSwitch value={view} onChange={v => { setView(v); setSelectedId(null); }} />
          {missing && <p className="text-sm text-on-surface-variant" data-testid="map-missing-line">{missing}</p>}
        </div>
      )}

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
          <span aria-hidden="true" className="material-symbols-outlined text-error text-5xl mb-3 block">error</span>
          <p className="text-error text-sm mb-3">{loadError}</p>
          <button onClick={loadHotels} className="px-4 py-2 min-h-11 rounded-full bg-primary text-on-primary text-sm font-medium">{t('Tekrar dene')}</button>
        </div>
      ) : list.length === 0 && amenities.length > 0 ? (
        <div><AmenityEmpty codes={amenities} onClear={() => setAmenities([])} /><AmenityLoosen codes={amenities} countWithout={countWithout} onDrop={c => setAmenities(amenities.filter(x => x !== c))} /></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12">
          <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">hotel</span>
          <p className="text-on-surface-variant text-sm">{moreRooms !== null && searchActive && !search && !hasHotelFilters(filters) ? listRoomsEmptyText(activeQuery!.rooms, t) : searchActive || search || hasHotelFilters(filters) ? t('Otel bulunamadı') : t('Şu an satışta otel yok.')}</p>
          <LoosenButtons steps={loosen} onPick={st => { setSearch(st.search); setFilters(st.filters); }} />
          {moreRooms !== null && searchActive && activeQuery && (
            <button type="button" data-testid="list-more-rooms" onClick={() => { const next = new URLSearchParams(paramsText); next.set('rooms', String(moreRooms)); router.push(`/hotels?${next.toString()}`); }}
              className="mt-3 min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary">
              {planRoomsEmptyButton(moreRooms, t)}
            </button>
          )}
        </div>
      ) : mapOn && desktop ? (
        <div className="grid grid-cols-[minmax(0,26rem)_minmax(0,1fr)] gap-6" data-testid="results-split">
          <div className="space-y-space-md">
            {shownList.map(hotel => (
              <div key={hotel.id} id={`hotel-card-${hotel.id}`} className={`scroll-mt-24 rounded-photo transition-shadow motion-reduce:transition-none ${
                selectedId === hotel.id ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface' : ''}`}
                onMouseEnter={() => setHighlightId(hotel.id)} onMouseLeave={() => setHighlightId(null)}
                onFocus={() => setHighlightId(hotel.id)} onBlur={() => setHighlightId(null)}>
                {cardFor(hotel)}
              </div>
            ))}
          </div>
          <div className="sticky top-16 h-[calc(100dvh-4rem)] overflow-hidden rounded-photo shadow-card">
            <ResultsMap hotels={mapHotels} selectedId={selectedId} highlightId={highlightId} onSelect={selectPin} desktop />
          </div>
        </div>
      ) : mapOn ? (
        <div className="h-[calc(100dvh-var(--customer-bottom-bar,0px)-8rem)] min-h-[24rem] overflow-hidden rounded-photo shadow-card">
          <ResultsMap hotels={mapHotels} selectedId={selectedId} onSelect={selectPin} desktop={false} onList={() => { setView('list'); setSelectedId(null); }} />
        </div>
      ) : areaSplit ? (
        <div className="space-y-space-md" data-testid="area-groups">
          {areaSplit.inside.length > 0 ? (
            <section aria-labelledby="area-inside" className="space-y-space-md">
              <h3 id="area-inside" className="text-base font-semibold text-on-surface">{areaHeading(areaSplit.area, areaSplit.inside.length, t)}</h3>
              <div className="grid gap-space-md sm:grid-cols-2 xl:grid-cols-3">{areaSplit.inside.map(hotel => cardFor(hotel))}</div>
            </section>
          ) : (
            <p role="status" className="text-sm text-on-surface-variant">{areaEmptyText(areaSplit.area, areaCity, t)}</p>
          )}
          {areaSplit.others.length > 0 && (
            <section aria-labelledby="area-others" className="space-y-space-md">
              {areaSplit.inside.length > 0 && <h3 id="area-others" className="text-base font-semibold text-on-surface">{othersHeading(areaCity, t)}</h3>}
              <div className="grid gap-space-md sm:grid-cols-2 xl:grid-cols-3">{areaSplit.others.map(hotel => cardFor(hotel))}</div>
            </section>
          )}
        </div>
      ) : (
        <div className="grid gap-space-md sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map(hotel => cardFor(hotel))}
        </div>
      )}
    </div>
  );

  function cardFor(hotel: CardHotel) {
            const query = activeQuery ?? {
              checkIn: formCheckIn,
              checkOut: formCheckOut,
              rooms: formRooms,
              adults: formAdults,
              childrenAges: formChildrenAges,
            };
            const href = `/hotels/${hotel.id}?${stayQueryString(query)}${amenityKey ? `&amenities=${encodeURIComponent(amenityKey)}` : ''}`;
            const offer = searchActive && activeQuery ? hotel.cheapestOffer : null;
            const nightly = offer
              ? (offer.nights > 0 ? { amount: Math.round(offer.totalAmount / offer.nights), currency: offer.currency } : null)
              : !searchActive ? hotel.fromPrice ?? null : null;
            const badges = offer && activeQuery ? {
              meal: offer.mealPlan && MEAL_PLAN_LABEL[offer.mealPlan as keyof typeof MEAL_PLAN_LABEL] ? t(MEAL_PLAN_LABEL[offer.mealPlan as keyof typeof MEAL_PLAN_LABEL]) : null,
              policy: offerPolicyText(offer.cancellationPolicy, offer.freeCancellationDaysBefore, activeQuery.checkIn, new Date(), t),
            } : null;
            return (
              <HotelPhotoCard key={hotel.id} href={href} name={hotel.name} town={cityCountryLine(hotel.city, hotel.country)}
                coverUrl={hotelCoverUrl(API_BASE, hotel)} coverCredit={hotel.coverCredit}
                averageScore={hotel.averageScore} reviewCount={hotel.reviewCount} starRating={hotel.starRating} nightly={nightly}
                nightlyLabel={offer && activeQuery && activeQuery.rooms >= 2 ? nightlyForText(activeQuery.rooms, t) : undefined}
                detail={offer ? (
                  <>
                    <p className="text-on-surface">{t('{count} gece, toplam', { count: offer.nights })} <span className="num-strong">{landingMoney(offer.totalAmount, offer.currency, locale)}</span></p>
                    {activeQuery && perPersonText(offer.totalAmount, activeQuery.adults + activeQuery.childrenAges.length, offer.currency, t, locale) && (
                      <p className="num" data-testid="hotel-per-person">{perPersonText(offer.totalAmount, activeQuery.adults + activeQuery.childrenAges.length, offer.currency, t, locale)}</p>
                    )}
                    {badges && <p>{[badges.meal, badges.policy].filter(Boolean).join(' · ')}</p>}
                  </>
                ) : nightly ? <p>{landingNightlyMeaning(formAdults, formChildrenAges.length, t)}</p> : <p>{t('Müsaitlik ve fiyatları görün')}</p>}
                action={<FavouriteHeart hotelId={hotel.id} favourite={favouriteIds.includes(hotel.id)} busy={busyIds.includes(hotel.id)} onToggle={toggleFavourite} />} />
            );
  }
}

export default function HotelsPage() {
  return <Suspense fallback={null}><HotelsContent /></Suspense>;
}

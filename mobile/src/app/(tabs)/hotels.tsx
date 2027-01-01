import { countryLabel } from '@/features/places/country';
import { HotelPriceAlert } from '@/components/hotel/HotelPriceAlert';
import { useState } from 'react';
import { partyText, resizeParty, splitAges } from '@/features/partyText';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { API_URL } from '@/config';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { AmenityEmpty, AmenityFilterButton } from '@/components/hotel/AmenityFilter';
import { AmenityLoosen, LoosenButtons } from '@/components/hotel/HotelLoosen';
import { hotelLoosenSteps } from '@/features/hotels/empty';
import { amenityParam, parseAmenityParam } from '@/features/hotels/amenities';
import { useBackToForm } from '@/features/nav/useBackToForm';
import { PlaceField } from '@/components/PlaceField';
import { hotelCitySuggestions } from '@/features/places/api';
import { resolvePlace, type Suggestion } from '@/features/places/fold';
import type { Hotel, StayQuery } from '@/api';
import { discoverHotels, hotelCoverUrl, hotelsApi, stayQueryString } from '@/features/hotels/api';
import { LANDING_QUERY, landingCardLabel, landingPriceText } from '@/features/hotels/landing';
import { useT } from '@/i18n/LanguageContext';
import { useAsync } from '@/features/useAsync';
import { setReturnTo } from '@/features/auth/gate';
import { FavouriteError } from '@/features/favourites/HeartButton';
import { AsyncView, Button, ErrorBanner, Muted } from '@/components/ui';
import { AppHeader } from '@/components/AppHeader';
import { ExploreHeader } from '@/components/explore/ExploreHeader';
import { HotelPhotoCard, HotelPhotoCardSkeleton } from '@/components/explore/HotelPhotoCard';
import { ratingChip } from '@/features/hotel/detail';
import { PhotoFallback } from '@/components/PhotoFallback';
import { CoverCredit } from '@/components/CoverCredit';
import { DateField } from '@/components/DateField';
import { Stepper } from '@/components/Stepper';
import { AgePicker, ageRange } from '@/components/AgeGrid';
import { addDays, fmtDate, isoDate, istanbulToday, istanbulTodayIso, parseIsoDate, validateStayDates } from '@/features/dates';
import { hotelsNoRoomsText, nextRooms, searchWithRoomsText } from '@/features/hotels/roomsParty';
import { MAX_ADULTS_PER_ROOM, MAX_CHILD_AGE, MAX_CHILDREN, MAX_ROOMS, clampInt, maxAdultsFor } from '@/features/hotels/guests';
import { RecentSearches } from '@/components/RecentSearches';
import { chipLabel, chipText, type HotelRecent } from '@/features/recent/helpers';
import { useRecent } from '@/features/recent/useRecent';
import { recentHotelLabel } from '@/features/recentHotels/helpers';
import { useRecentHotels } from '@/features/recentHotels/useRecentHotels';
import { resultPriceInfo } from '@/features/hotels/resultPrice';
import { applyHotelFilters, DEFAULT_HOTEL_FILTERS, hotelFilterCounts, type HotelFilters } from '@/features/hotels/filters';
import { HotelFilterBar, ResultSummary } from '@/components/ResultFilterBar';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useTrip, useTripPrefill } from '@/features/trip/TripContext';
import { hasPrefill, hotelPrefill } from '@/features/trip/trip';
import { TripHint } from '@/features/trip/TripHint';
import { ResultsMap, type MapHotel } from '@/components/map/ResultsMap';
import { ViewSwitch, type ResultsView } from '@/components/map/ViewSwitch';
import { inAppMapsAvailable } from '@/components/map/mapsAvailable';
import { missingLine, nightlyOf, pinPoint } from '@/features/hotel/map';
import { NextTripCard } from '@/features/orders/NextTripCard';
import { PackageShelf } from '@/components/packages/PackageShelf';
import { TourShelf } from '@/components/tours/TourShelf';
import { areaEmptyText, areaHeading, areaOf, othersHeading, splitByArea } from '@/features/hotels/area';
import { GroupLimitLink } from '@/features/group/GroupLimitLink';

function stayDate(iso: string) {
  const d = parseIsoDate(iso);
  return d ? fmtDate(d) : iso;
}

export default function Hotels() {
  const router = useRouter();
  const { t, locale } = useT();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  // D139: "Aynı şehirde, aynı tarihlerde otel bul" opens this tab with city and stay (only valid future dates are taken)
  const link = useLocalSearchParams<{ city?: string; checkIn?: string; checkOut?: string }>();
  const linkStay = /^\d{4}-\d{2}-\d{2}$/.test(link.checkIn ?? '') && /^\d{4}-\d{2}-\d{2}$/.test(link.checkOut ?? '')
    && (link.checkIn as string) >= istanbulTodayIso() && (link.checkOut as string) > (link.checkIn as string)
    && !!parseIsoDate(link.checkIn as string) && !!parseIsoDate(link.checkOut as string);
  const [city, setCity] = useState(() => (typeof link.city === 'string' ? link.city.slice(0, 80) : ''));
  const [citySel, setCitySel] = useState<Suggestion | null>(() => (typeof link.city === 'string' && link.city.trim() ? { key: link.city.slice(0, 80), title: link.city.slice(0, 80), value: link.city.slice(0, 80) } : null));
  const [cityError, setCityError] = useState<string | undefined>(undefined);
  const [checkIn, setCheckIn] = useState(() => (linkStay ? parseIsoDate(link.checkIn as string) as Date : addDays(istanbulToday(), 7)));
  const [checkOut, setCheckOut] = useState(() => (linkStay ? parseIsoDate(link.checkOut as string) as Date : addDays(istanbulToday(), 9)));
  const [rooms, setRooms] = useState(1);
  const [adults, setAdults] = useState(2);
  const [roomsRaisedAdults, setRoomsRaisedAdults] = useState<number | null>(null);
  const [ages, setAges] = useState<number[]>([]);
  const [guestsOpen, setGuestsOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [query, setQuery] = useState<StayQuery | null>(null);
  const [searchCity, setSearchCity] = useState('');
  const [searchArea, setSearchArea] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [filters, setFilters] = useState<HotelFilters>(DEFAULT_HOTEL_FILTERS);
  const [view, setView] = useState<ResultsView>('list');
  // D123 5.4: amenities stay in the address (route params); unknown codes are dropped, the server filters on the rest.
  const { amenities: amenityRaw } = useLocalSearchParams<{ amenities?: string }>();
  const amenityKey = amenityParam(parseAmenityParam(amenityRaw ?? null));
  const amenities = parseAmenityParam(amenityKey);
  const setAmenities = (codes: string[]) => router.setParams({ amenities: amenityParam(codes) || undefined });
  // i3: true counts for "search without this amenity"
  const countWithout = (codes: string[]) => (query ? hotelsApi.search(query, searchCity, codes).then((r) => r.length)
    : discoverHotels({ ...LANDING_QUERY, ...(citySel?.value ? { city: String(citySel.value) } : {}), amenities: codes }).then((p) => p.total ?? p.items.length));
  const dropAmenity = (c: string) => setAmenities(amenities.filter((x) => x !== c));
  const state = useAsync(() => (query ? hotelsApi.search(query, searchCity, parseAmenityParam(amenityKey)) : Promise.resolve([] as Hotel[])), [query, searchCity, amenityKey], query !== null);

  // i3-3: the list under the form shows the city the box shows (a chosen or prefilled city), not every city
  const landingCity = citySel?.value ? String(citySel.value) : undefined;
  const landing = useAsync(() => discoverHotels({ ...LANDING_QUERY, ...(landingCity ? { city: landingCity } : {}), amenities: parseAmenityParam(amenityKey) }), [amenityKey, landingCity]);
  const landingItems = landing.data?.items ?? [];
  const recent = useRecent('hotel');
  const recentHotels = useRecentHotels();
  const { writeTrip } = useTrip();
  // Trip context prefill (TRIP-CONTEXT-CONTRACT 3): only while the form is untouched, never searches by itself.
  const prefill = useTripPrefill((t) => {
    const p = hotelPrefill(t, istanbulTodayIso(), MAX_ADULTS_PER_ROOM);
    if (!hasPrefill(p)) return false;
    if (p.city) { setCity(p.city); setCitySel({ key: p.city, title: p.city, value: p.city }); setCityError(undefined); }
    const cin = p.checkIn ? parseIsoDate(p.checkIn) : null;
    const cout = p.checkOut ? parseIsoDate(p.checkOut) : null;
    if (cin && cout) { setCheckIn(cin); setCheckOut(cout); }
    if (p.adults) { setRooms(1); setAdults(p.adults); }
    return true;
  }, false, 'HOTEL');
  const edit = prefill.touch;
  const clearPrefill = () => {
    edit();
    setCity(''); setCitySel(null); setCityError(undefined);
    setCheckIn(addDays(istanbulToday(), 7)); setCheckOut(addDays(istanbulToday(), 9));
    setRooms(1); setAdults(2); setAges([]); setFormError(null);
  };
  const runSearch = (cityValue: string, cin: Date, cout: Date, nRooms: number, nAdults: number, nAges: number[]) => {
    const err = validateStayDates(isoDate(cin), isoDate(cout));
    setFormError(err);
    if (err) return;
    writeTrip({ source: 'HOTEL', city: cityValue, start: isoDate(cin), end: isoDate(cout), adults: nAdults });
    setSearchCity(cityValue);
    setFilters(DEFAULT_HOTEL_FILTERS);
    setView('list');
    setQuery({ checkIn: isoDate(cin), checkOut: isoDate(cout), rooms: nRooms, adults: nAdults, childrenAges: nAges });
    setCollapsed(true);
    recent.add({ city: cityValue, checkIn: isoDate(cin), checkOut: isoDate(cout), rooms: nRooms, adults: nAdults, childrenAges: nAges });
  };
  const search = async () => {
    const picked = await resolvePlace(city, citySel, hotelCitySuggestions);
    if (!picked) { setCityError(t('Şehir seçin')); return; }
    setCitySel(picked); setCityError(undefined);
    setSearchArea(areaOf(picked));
    runSearch(picked.value, checkIn, checkOut, rooms, adults, ages);
  };
  const pickRecent = (e: HotelRecent) => {
    const cin = parseIsoDate(e.checkIn);
    const cout = parseIsoDate(e.checkOut);
    if (!cin || !cout) return;
    edit();
    setCity(e.city); setCitySel({ key: e.city, title: e.city, value: e.city }); setCityError(undefined);
    setCheckIn(cin); setCheckOut(cout); setRooms(e.rooms); setAdults(e.adults); setAges(e.childrenAges);
    setSearchArea(null);
    runSearch(e.city, cin, cout, e.rooms, e.adults, e.childrenAges);
  };
  const login = () => { setReturnTo('/hotels'); router.navigate('/(auth)/login'); };
  const showForm = !(query && collapsed);
  useBackToForm(!showForm, () => setCollapsed(false));
  const moreRooms = query ? nextRooms(query.rooms, query.adults, query.childrenAges.length) : null;
  // i2: one way to count people, babies (under 2) apart
  const guestsText = `${t('{count} oda', { count: rooms })} · ${partyText(adults, ages, 0, t)}`;

  // Harita (HOTEL-MAP-CONTRACT 4): the switch shows when at least one result can be pinned; the map shows the filtered set.
  const results = query && !showForm && !state.loading && !state.error ? state.data ?? [] : [];
  const canMap = inAppMapsAvailable() && results.some((h) => pinPoint(h) !== null);
  const filtered = canMap ? applyHotelFilters(results, filters) : [];
  const mapHotels: MapHotel[] = filtered.flatMap((h) => {
    const point = pinPoint(h);
    return point ? [{
      id: h.id, name: h.name, place: `${h.city}, ${countryLabel(h.country)}`, cover: hotelCoverUrl(API_URL, h), coverCredit: h.coverCredit,
      rating: ratingChip(h.averageScore, h.reviewCount, locale, t), nightly: nightlyOf(h.cheapestOffer), point,
    }] : [];
  });
  const missing = canMap ? missingLine(filtered.length, mapHotels.length, t) : null;
  const mapOn = canMap && view === 'map';
  const switchBlock = canMap ? (
    <View style={s.switchBlock}>
      <ViewSwitch value={view} onChange={setView} />
      {missing ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]} testID="map-missing-line">{missing}</Text> : null}
    </View>
  ) : null;
  const openHotel = (id: string) => { if (query) router.push(`/hotel/${id}?${stayQueryString(query)}`); };

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {showForm || !query ? (
        <ExploreHeader title={t('Keşfet')} onLogin={login} />
      ) : (
        <AppHeader
          title={searchCity ? t('{city} otelleri', { city: searchCity }) : t('Oteller')}
          subtitle={`${stayDate(query.checkIn)} - ${stayDate(query.checkOut)} · ${[t('{count} oda', { count: query.rooms }), partyText(query.adults, query.childrenAges, 0, t)].join(', ')}`}
          onBack={() => setCollapsed(false)}
        />
      )}
      {mapOn ? (
        <View style={s.root}>
          <View style={s.mapTop}>
            {switchBlock}
            <HotelFilterBar value={filters} onChange={setFilters} counts={hotelFilterCounts(results)} />
          </View>
          <ResultsMap hotels={mapHotels} onOpen={openHotel} onList={() => setView('list')} />
        </View>
      ) : (
      <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {showForm ? (
          <>
            <NextTripCard />
            <PackageShelf />
            <TourShelf />
            <View style={s.card}>
              <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Otel arayın')}</Text>
              <PlaceField recentKind="hotelCity" label={t('Şehir')} placeholder={t('Şehir yazın, örn. Ankara')} required value={city} selected={citySel} error={cityError}
                fetchSuggestions={(q) => hotelCitySuggestions(q, t)} browse
                onChangeText={(v) => { edit(); setCity(v); setCitySel(null); setCityError(undefined); }}
                onSelect={(sg) => { edit(); setCity(sg.title); setCitySel(sg); setCityError(undefined); }} />
              <View style={s.row}>
                <View style={s.half}>
                  <DateField compact label={t('Giriş tarihi')} value={checkIn} minimumDate={istanbulToday()} onChange={(d) => {
                    edit();
                    setCheckIn(d);
                    if (checkOut <= d) setCheckOut(addDays(d, 1));
                  }} />
                </View>
                <View style={s.half}>
                  <DateField compact label={t('Çıkış tarihi')} value={checkOut} minimumDate={addDays(checkIn, 1)} onChange={(d) => { edit(); setCheckOut(d); }} />
                </View>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Misafirler: {guests}', { guests: guestsText })} accessibilityState={{ expanded: guestsOpen }} onPress={() => setGuestsOpen((v) => !v)} style={s.guests}>
                <MaterialCommunityIcons name="account-multiple-outline" size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
                <View style={{ flex: 1 }}>
                  <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t('Misafirler')}</Text>
                  <Text numberOfLines={1} style={[type.titleMd, { color: color.onSurface }]}>{guestsText}</Text>
                </View>
                <MaterialCommunityIcons name={guestsOpen ? 'chevron-up' : 'chevron-down'} size={22} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
              </Pressable>
              {guestsOpen ? (
                <View style={s.steppers}>
                  <Stepper label={t('Oda')} value={rooms} min={1} max={MAX_ROOMS} onChange={(n) => { edit(); setRooms(n); setRoomsRaisedAdults(adults < n ? n : null); setAdults((a) => Math.min(maxAdultsFor(n), Math.max(a, n))); }} />
                  {/* y4: the adults a room count raised are said, so 3 rooms and 4 more adults do not surprise with 7 */}
                  {roomsRaisedAdults != null ? <Muted>{t('Her odada en az bir yetişkin olmalı, yetişkin sayısı {count} oldu.', { count: roomsRaisedAdults })}</Muted> : null}
                  {rooms >= MAX_ROOMS ? <GroupLimitLink /> : null}
                  <Stepper label={t('Yetişkin')} value={adults} min={rooms} max={maxAdultsFor(rooms)} onChange={(n) => { edit(); setAdults(n); }} />
                  {/* i2: children (2-17) and babies (0-1) apart, one ages list sent as before */}
                  <Stepper label={t('Çocuk (2-17)')} value={splitAges(ages).childAges.length} min={0} max={MAX_CHILDREN} onChange={(n) => { edit(); setAges((a) => resizeParty(a, n, splitAges(a).infants, MAX_CHILDREN)); }} />
                  <Stepper label={t('Bebek (0-1)')} value={splitAges(ages).infants} min={0} max={MAX_CHILDREN} onChange={(n) => { edit(); setAges((a) => resizeParty(a, splitAges(a).childAges.length, n, MAX_CHILDREN)); }} />
                  {ages.map((a, i) => (
                    a <= 1
                      ? <AgePicker key={i} label={t('Bebek {index} yaşı', { index: i + 1 - splitAges(ages).childAges.length })} options={ageRange(0, 1)} value={a} onPick={(n) => { edit(); setAges((cur) => cur.map((x, j) => (j === i ? clampInt(n, 0, 1) : x))); }} />
                      : <AgePicker key={i} label={t('Çocuk {index} yaşı', { index: i + 1 })} options={ageRange(2, MAX_CHILD_AGE)} value={a} onPick={(n) => { edit(); setAges((cur) => cur.map((x, j) => (j === i ? clampInt(n, 2, MAX_CHILD_AGE) : x))); }} />
                  ))}
                </View>
              ) : null}
              <ErrorBanner message={formError} />
              <TripHint visible={prefill.filled} onClear={clearPrefill} />
              <Button title={t('Otelleri göster')} onPress={search} loading={query !== null && state.loading} busyTitle={t('Aranıyor...')} />
            </View>
            <RecentSearches items={recent.items} text={(e) => chipText('hotel', e, t)} label={(e) => chipLabel('hotel', e, t)} onPick={pickRecent} onClear={recent.clear} />
            {recentHotels.length > 0 ? (
              <View style={s.recentHotels}>
                <Text {...subHeading} style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t('Son baktığınız oteller')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.recentHotelsRow}>
                  {recentHotels.map((e) => (
                    <Pressable key={e.hotelId} accessibilityRole="button" accessibilityLabel={recentHotelLabel(e)} onPress={() => router.push(`/hotel/${e.hotelId}?${stayQueryString({ checkIn: isoDate(checkIn), checkOut: isoDate(checkOut), rooms, adults, childrenAges: ages })}`)} style={s.recentHotelCard}>
                      {e.coverUrl ? (
                        <Image source={{ uri: e.coverUrl }} accessibilityLabel={e.name} contentFit="cover" style={s.recentHotelCover} />
                      ) : (
                        <PhotoFallback style={s.recentHotelCover} />
                      )}
                      {e.coverUrl ? <CoverCredit credit={e.coverCredit} padded={false} /> : null}
                      <Text numberOfLines={1} style={[type.labelLg, { color: color.onSurface }]}>{e.name}</Text>
                      <Text numberOfLines={1} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{e.city}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}
            {!landing.loading && !landing.error && (landingItems.length > 0 || amenities.length > 0) ? (
              <AmenityFilterButton value={amenities} onChange={setAmenities} />
            ) : null}
            {!landing.loading && !landing.error && landingItems.length === 0 && amenities.length > 0 ? (
              <><AmenityEmpty codes={amenities} onClear={() => setAmenities([])} /><AmenityLoosen codes={amenities} countWithout={countWithout} onDrop={dropAmenity} /></>
            ) : null}
            {landing.loading ? (
              <View accessible accessibilityLabel={t('Satıştaki oteller yükleniyor')} style={s.landing}>
                <HotelPhotoCardSkeleton />
                <HotelPhotoCardSkeleton />
              </View>
            ) : !landing.error && landingItems.length > 0 ? (
              <View style={s.landing}>
                <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{landingCity ? t('{city}: satıştaki oteller', { city: landingCity }) : t('Satıştaki oteller')}</Text>
                {landingItems.map((h) => (
                  <HotelPhotoCard key={h.id} hotelId={h.id} cover={hotelCoverUrl(API_URL, h)} coverCredit={h.coverCredit} name={h.name} place={h.city} starRating={h.starRating}
                    rating={ratingChip(h.averageScore, h.reviewCount, locale, t)} noReviews={h.reviewCount === 0} price={landingPriceText(h.fromPrice, locale, t)} detail={t('{count} kişi, 1 gece · önümüzdeki 30 günün en düşüğü', { count: LANDING_QUERY.adults })}
                    accessibilityLabel={landingCardLabel(h, locale, t)} returnTo="/hotels"
                    onPress={() => router.push(`/hotel/${h.id}?${stayQueryString({ checkIn: isoDate(checkIn), checkOut: isoDate(checkOut), rooms, adults, childrenAges: ages })}${amenityKey ? `&amenities=${encodeURIComponent(amenityKey)}` : ''}`)} />
                ))}
                <FavouriteError />
              </View>
            ) : null}
          </>
        ) : null}
        {query && !showForm ? <AmenityFilterButton value={amenities} onChange={setAmenities} /> : null}
        {/* D130: price alert for the city search that is shown */}
        {query && !showForm && searchCity ? (
          <HotelPriceAlert stay={{ city: searchCity, checkIn: query.checkIn, checkOut: query.checkOut, adults: query.adults, rooms: query.rooms, childrenAges: query.childrenAges }} returnPath="/hotels" />
        ) : null}
        {query && !showForm && (
          <AsyncView<Hotel[]> state={state} isEmpty={(d) => d.length === 0} emptyText={amenities.length > 0 ? ' ' : moreRooms ? hotelsNoRoomsText(query.rooms, t) : t('Bu tarihlerde uygun otel bulunamadı.')}
            loadingView={(
              <View accessible accessibilityLabel={t('Oteller yükleniyor')} style={s.landing}>
                <HotelPhotoCardSkeleton />
                <HotelPhotoCardSkeleton />
              </View>
            )}>
            {(hotels) => (
              <>
                {switchBlock}
                <HotelFilterBar value={filters} onChange={setFilters} counts={hotelFilterCounts(hotels)} />
                {(() => {
                  const shown = applyHotelFilters(hotels, filters);
                  // PERSONA-FIXES 9.6: the district picked ("Kaş (Antalya)") comes first, then the rest of the province
                  const split = splitByArea(shown, searchArea);
                  const card = (h: Hotel) => {
                    const price = resultPriceInfo(h.cheapestOffer, query.checkIn, undefined, locale, t);
                    return (
                      <HotelPhotoCard key={h.id} hotelId={h.id} cover={hotelCoverUrl(API_URL, h)} coverCredit={h.coverCredit} name={h.name} place={`${h.city}, ${countryLabel(h.country)}`}
                        starRating={h.starRating} rating={ratingChip(h.averageScore, h.reviewCount, locale, t)} noReviews={h.reviewCount === 0}
                        price={price ? `${price.lead} ${price.amount}` : null} detail={price ? price.badges.join(' · ') : null}
                        accessibilityLabel={price ? `${h.name}, ${h.city}, ${price.line}, ${price.badges.join(', ')}` : `${h.name}, ${h.city}`}
                        returnTo="/hotels" onPress={() => router.push(`/hotel/${h.id}?${stayQueryString(query)}${amenityKey ? `&amenities=${encodeURIComponent(amenityKey)}` : ''}`)} />
                    );
                  };
                  return (
                    <>
                <ResultSummary kind="hotel" total={hotels.length} shown={shown.length} onClear={() => setFilters({ ...DEFAULT_HOTEL_FILTERS, sort: filters.sort })} />
                {shown.length === 0 ? <LoosenButtons steps={hotelLoosenSteps(hotels, '', filters, applyHotelFilters, (rows) => rows, t)} onPick={(st) => setFilters(st.filters)} /> : null}
                {split ? (
                  <>
                    {split.inside.length > 0
                      ? <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{areaHeading(split.area, split.inside.length, t)}</Text>
                      : <Text accessibilityLiveRegion="polite" style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{areaEmptyText(split.area, searchCity, t)}</Text>}
                    {split.inside.map(card)}
                    {split.inside.length > 0 && split.others.length > 0
                      ? <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{othersHeading(searchCity, t)}</Text> : null}
                    {split.others.map(card)}
                  </>
                ) : shown.map(card)}
                    </>
                  );
                })()}
                <FavouriteError />
              </>
            )}
          </AsyncView>
        )}
        {query && !showForm && amenities.length > 0 && !state.loading && !state.error && state.data && state.data.length === 0 ? (
          <><AmenityEmpty codes={amenities} onClear={() => setAmenities([])} /><AmenityLoosen codes={amenities} countWithout={countWithout} onDrop={dropAmenity} /></>
        ) : null}
        {query && !showForm && amenities.length === 0 && moreRooms && !state.loading && !state.error && state.data && state.data.length === 0 ? (
          <Button title={searchWithRoomsText(moreRooms, t)} kind="secondary" onPress={() => { setRooms(moreRooms); setAdults((a) => Math.max(a, moreRooms)); runSearch(searchCity, checkIn, checkOut, moreRooms, Math.max(adults, moreRooms), ages); }} />
        ) : null}
      </ScrollView>
      )}
    </View>
  );
}

const makeStyles = ({ color, radius, card, shadow }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.lg },
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.md, ...shadow },
  row: { flexDirection: 'row', gap: space.md },
  half: { flex: 1 },
  recentHotels: { gap: space.xs },
  landing: { gap: space.md },
  recentHotelsRow: { gap: space.md },
  recentHotelCard: { width: 144, minHeight: MIN_TOUCH, gap: 2 },
  recentHotelCover: { width: 144, height: 96, borderRadius: radius.md },
  guests: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: color.surfaceLowest, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, paddingHorizontal: space.md },
  steppers: { gap: space.md },
  switchBlock: { gap: space.sm },
  mapTop: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.sm, gap: space.sm, backgroundColor: color.surface },
});

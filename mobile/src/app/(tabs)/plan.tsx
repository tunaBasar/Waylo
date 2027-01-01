import { useRef, useState, type ComponentRef } from 'react';
import { DateField } from '@/components/DateField';
import { exactDatesProblem, nightsBetween } from '@/features/plan/planDates';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { AmenityEmpty, AmenityFilterButton } from '@/components/hotel/AmenityFilter';
import { amenityParam, parseAmenityParam } from '@/features/hotels/amenities';
import { useBackToForm } from '@/features/nav/useBackToForm';
import { API_URL } from '@/config';
import { ApiError, type HotelDiscoveryItem } from '@/api';
import { PlaceField } from '@/components/PlaceField';
import { hotelCitySuggestions } from '@/features/places/api';
import { resolvePlace, type Suggestion } from '@/features/places/fold';
import { discoverHotels, hotelCoverUrl, type DiscoverSort } from '@/features/hotels/api';
import { setReturnTo } from '@/features/auth/gate';
import { FavouriteError } from '@/features/favourites/HeartButton';
import { HotelPhotoCard } from '@/components/explore/HotelPhotoCard';
import { usePlan } from '@/features/plan/PlanContext';
import { ddMM, budgetMaxPrice, budgetSubtitle, emptyText, PLAN_BUDGETS, PLAN_MAX_ADULTS, PLAN_MIN_ADULTS, PLAN_PAGE_SIZE, PLAN_WINDOWS, planListHeading, planWindow, windowEnd, type PlanWindow, type PlanBudgetChoice, type PlanWindowChoice } from '@/features/plan/plan';
import { areaEmptyText, areaHeading, areaOf, othersHeading, splitByArea } from '@/features/hotels/area';
import { PopularCities, usePopularCities } from '@/features/plan/PopularCities';
import { homeGreeting, pickFeatured, pickHero } from '@/features/plan/home';
import { OptionSheet } from '@/components/OptionSheet';
import type { Mode } from '@/components/SearchHeader';
import { HomeHero } from '@/components/home/HomeHero';
import { FeaturedCity, ProductButtons } from '@/components/home/HomeSections';
import { TourShelf } from '@/components/tours/TourShelf';
import { useAuth } from '@/features/auth/AuthContext';
import { useCart } from '@/features/cart/CartContext';
import { scoreText } from '@/features/reviews/api';
import { money } from '@/features/format';
import { AppHeader } from '@/components/AppHeader';
import { Stepper } from '@/components/Stepper';
import { Button, ErrorBanner, Muted } from '@/components/ui';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useTrip, useTripPrefill } from '@/features/trip/TripContext';
import { hotelPrefill, tripFlightAges } from '@/features/trip/trip';
import { CHILD_FARE_HINT, showChildFareHint } from '@/features/flights/childFare';
import { planPeople, childAgeLabel, infantAgeLabel, NEW_CHILD_AGE, NEW_INFANT_AGE, PLAN_CHILD_LABEL, PLAN_INFANT_LABEL, planHotelChildAges, planHotelQuery, planPartyLimits, planPartyText, resizeAges, type PlanAges } from '@/features/plan/planParty';
import { usePlanRooms } from '@/features/plan/usePlanRooms';
import { MAX_PLAN_ROOMS, nextRooms, plannerNoRoomsText, roomsSubtitle, searchWithRoomsText } from '@/features/hotels/roomsParty';
import { TripHint } from '@/features/trip/TripHint';
import { TripIdeasPanel } from '@/components/home/TripIdeasPanel';
import { WorkPageBanner } from '@/components/home/WorkPageBanner';
import { trT } from '@/i18n/i18n';
import { addDays, isoDate, istanbulToday, istanbulTodayIso } from '@/features/dates';
import { useT } from '@/i18n/LanguageContext';
import { errorText } from '@/i18n/error-text';

const SORTS: { key: DiscoverSort; label: string }[] = [
  { key: 'price', label: trT('Fiyat') },
  { key: 'rating', label: trT('Puan') },
  { key: 'stars', label: trT('Yıldız') },
];

type Search = { city: string; area: string | null; adults: number; window: PlanWindow; /** topic 2: exact stay */ stay?: { checkIn: string; checkOut: string } | null; maxPrice: number | null; kids: number[]; party: PlanAges; rooms: number };
type Results = { items: HotelDiscoveryItem[]; total: number | null; lastPageSize: number };

/**
 * Ana Sayfa (D103, PHOTO-LED-DESIGN-CONTRACT 2.1) and the guided planner: step 1 (city + adults, the Tatil form on the
 * home) and step 2 (hotels with free rooms in the next 30 days).
 */
export default function Plan() {
  const { t, lang } = useT();
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { startPlan } = usePlan();
  const { user } = useAuth();
  const { items: cartItems } = useCart();
  const cities = usePopularCities();
  const featured = pickFeatured(cities);
  const hero = pickHero(cities, featured?.value ?? null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const bodyY = useRef(0);
  const formY = useRef(0);
  const [city, setCity] = useState('');
  const [citySel, setCitySel] = useState<Suggestion | null>(null);
  const [cityError, setCityError] = useState<string | undefined>(undefined);
  const [adults, setAdults] = useState(2);
  // D115: children and infants of the plan (flight legs carry them).
  const [childAges, setChildAges] = useState<number[]>([]);
  const [infantAges, setInfantAges] = useState<number[]>([]);
  const limits = planPartyLimits(adults);
  const { rooms, picked: roomsPicked, setRooms, reset: resetRooms } = usePlanRooms(adults, planPeople({ childAges, infantAges }));
  const [search, setSearch] = useState<Search | null>(null);
  const [windowChoice, setWindowChoice] = useState<PlanWindowChoice>('NOW');
  // topic 2: "Tarihler belli" = an exact stay instead of a window
  const [exact, setExact] = useState(false);
  const [stayIn, setStayIn] = useState<Date>(() => addDays(istanbulToday(), 7));
  const [stayOut, setStayOut] = useState<Date>(() => addDays(istanbulToday(), 10));
  const [exactError, setExactError] = useState<string | null>(null);
  const [budgetChoice, setBudgetChoice] = useState<PlanBudgetChoice>('ANY');
  const [showResults, setShowResults] = useState(false);
  const [sort, setSort] = useState<DiscoverSort>('price');
  const [results, setResults] = useState<Results | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | 'when' | 'budget'>(null);
  const seq = useRef(0);
  // D123 5.4: amenities stay in the address (route params); unknown codes are dropped, the server filters on the rest.
  const { amenities: amenityRaw } = useLocalSearchParams<{ amenities?: string }>();
  const amenities = parseAmenityParam(amenityRaw ?? null);
  const setAmenities = (codes: string[]) => {
    router.setParams({ amenities: amenityParam(codes) || undefined });
    if (search) void load(search, sort, 0, parseAmenityParam(codes));
  };
  const { writeTrip } = useTrip();
  // Trip context prefill of the home form (TRIP-CONTEXT-CONTRACT 3): city and travellers only, never searches by itself.
  const prefill = useTripPrefill((trip) => {
    const p = hotelPrefill(trip, istanbulTodayIso(), PLAN_MAX_ADULTS);
    if (p.city) { setCity(p.city); setCitySel({ key: p.city, title: p.city, value: p.city }); setCityError(undefined); }
    if (p.adults) setAdults(Math.max(PLAN_MIN_ADULTS, p.adults));
    const kids = tripFlightAges(trip, p.adults ?? 2);
    if (kids.childAges) setChildAges(kids.childAges);
    if (kids.infantAges) setInfantAges(kids.infantAges);
    return !!(p.city || p.adults);
  });
  const edit = prefill.touch;
  const clearPrefill = () => { edit(); setCity(''); setCitySel(null); setCityError(undefined); setAdults(2); setChildAges([]); setInfantAges([]); resetRooms(); };

  async function load(q: Search, by: DiscoverSort, page: number, codes: string[] = amenities) {
    const id = ++seq.current;
    setLoading(true); setError(null);
    if (page === 0) setResults(null);
    try {
      const r = await discoverHotels({ city: q.city, adults: q.adults, page, size: PLAN_PAGE_SIZE, sort: by, from: q.window.from, days: q.window.days, maxPrice: q.maxPrice ?? undefined, ...(q.kids.length ? { childrenAges: q.kids } : {}), rooms: q.rooms, amenities: codes });
      if (id !== seq.current) return;
      setResults((cur) => ({ items: page === 0 || !cur ? r.items : [...cur.items, ...r.items], total: r.total, lastPageSize: r.items.length }));
    } catch (e) {
      if (id !== seq.current) return;
      setError(e instanceof ApiError && e.isOffline ? t('Çevrimdışısınız. Fiyat ve müsaitlik için internet bağlantısı gerekir.') : errorText(e, t, lang, t('Oteller yüklenemedi')));
    } finally { if (id === seq.current) setLoading(false); }
  }

  const show = async (forced?: Suggestion, roomsOverride?: number) => {
    const picked = forced ?? await resolvePlace(city, citySel, hotelCitySuggestions);
    // The city field sits on top of the home, scroll back so the error is seen.
    if (!picked) { setCityError(t('Tatil şehri seçin')); scrollRef.current?.scrollTo({ y: 0, animated: true }); return; }
    setCitySel(picked); setCity(picked.title); setCityError(undefined);
    // PERSONA-FIXES 12.1: "Kaş (Antalya)" plans Antalya with the Kaş hotels first (rule of features/hotels/area.ts).
    const stay = exact ? { checkIn: isoDate(stayIn), checkOut: isoDate(stayOut) } : null;
    const problem = stay ? exactDatesProblem(stay.checkIn, stay.checkOut, istanbulTodayIso(), t) : null;
    setExactError(problem);
    if (problem) return;
    const q: Search = { city: picked.value, area: areaOf(picked), adults, stay, window: stay ? { from: stay.checkIn, days: nightsBetween(stay.checkIn, stay.checkOut) } : planWindow(windowChoice), maxPrice: budgetMaxPrice(budgetChoice), kids: planHotelChildAges({ childAges, infantAges }), party: { childAges, infantAges }, rooms: roomsOverride ?? rooms };
    if (roomsOverride) setRooms(roomsOverride);
    startPlan(q.city, q.adults, q.window.from, q.maxPrice, { childAges, infantAges, ...(roomsOverride ?? roomsPicked ? { rooms: roomsOverride ?? roomsPicked ?? undefined } : {}) });
    writeTrip({ source: 'HOTEL', city: q.city, adults: q.adults, childAges, infantAges });
    setShowResults(true);
    if (!search || search.city !== q.city || search.area !== q.area || search.adults !== q.adults || search.window.from !== q.window.from || search.window.days !== q.window.days || search.maxPrice !== q.maxPrice || search.kids.join(',') !== q.kids.join(',') || search.rooms !== q.rooms || !results) {
      setSearch(q);
      void load(q, sort, 0);
    }
  };
  const changeSort = (by: DiscoverSort) => { if (by === sort || !search) return; setSort(by); void load(search, by, 0); };
  const items = results?.items ?? [];
  const hasMore = results ? (results.total != null ? items.length < results.total : results.lastPageSize === PLAN_PAGE_SIZE) : false;
  const login = () => { setReturnTo('/plan'); router.navigate('/(auth)/login'); };
  const openCart = () => { if (user) router.navigate('/cart'); else { setReturnTo('/cart'); router.navigate('/(auth)/login'); } };
  const pickCity = (c: { value: string; title: string }) => { const sg: Suggestion = { key: c.value, title: c.title, value: c.value }; setCity(c.title); setCitySel(sg); setCityError(undefined); void show(sg); };
  // Tatil focuses the Tatil form; the other products open their search screens (hidden tabs, same forms as before).
  const pickProduct = (m: Mode) => {
    if (m === 'plan') { scrollRef.current?.scrollTo({ y: Math.max(0, bodyY.current + formY.current - space.lg), animated: true }); return; }
    router.navigate(`/${m}` as Href);
  };
  useBackToForm(showResults && !!search, () => setShowResults(false));

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {showResults && search ? (
        <AppHeader title={planListHeading(search.city, search.area, t)} subtitle={`${ddMM(search.window.from)} - ${ddMM(search.stay ? search.stay.checkOut : windowEnd(search.window))} · ${planPartyText(search.adults, search.party, t)}${roomsSubtitle(search.rooms, t)}${budgetSubtitle(search.maxPrice, t)}`} onBack={() => setShowResults(false)} />
      ) : null}
      <ScrollView ref={scrollRef} style={s.root} contentContainerStyle={!showResults || !search ? s.homeContent : s.content} keyboardShouldPersistTaps="handled">
        {!showResults || !search ? (
          <>
            <WorkPageBanner signedIn={!!user} />
            <HomeHero greeting={homeGreeting(user as { firstName?: string } | null, t)} cartCount={cartItems.length} onCart={openCart}
              onLogin={user ? undefined : login}
              photo={hero?.cover ? { uri: hero.cover, credit: hero.credit } : null} />
            <View style={s.homeBody} onLayout={(e) => { bodyY.current = e.nativeEvent.layout.y; }}>
              {/* Overlaps the photo band; picking a city starts the Tatil flow with the form's when/who/budget. */}
              <PlaceField variant="hero" recentKind="hotelCity" label={t('Nereye')} placeholder={t('Tatil şehri arayın, örn. Antalya')} required value={city} selected={citySel} error={cityError}
                fetchSuggestions={(q) => hotelCitySuggestions(q, t)} browse
                onChangeText={(text) => { edit(); setCity(text); setCitySel(null); setCityError(undefined); }}
                onSelect={(sg) => { edit(); setCity(sg.title); setCitySel(sg); setCityError(undefined); void show(sg); }} />
              <ProductButtons onPick={pickProduct} />
              {featured ? <FeaturedCity city={featured} onPress={() => pickCity(featured)} /> : null}
              <TourShelf />
              {/* No promo card: there is no campaign API yet (D103 1.4, no fake promotions). */}
              <View style={s.card} onLayout={(e) => { formY.current = e.nativeEvent.layout.y; }}>
              <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Tatil planla')}</Text>
              <FieldRow icon="calendar-blank-outline" label={t('Ne zaman')} value={exact ? t('Tarihler belli') : t(PLAN_WINDOWS.find((o) => o.key === windowChoice)?.label ?? '')} onPress={() => setSheet('when')} />
              {exact ? (
                <View style={{ gap: 8 }}>
                  <DateField label={t('Giriş')} value={stayIn} minimumDate={istanbulToday()} onChange={(d) => { edit(); setStayIn(d); if (stayOut <= d) setStayOut(addDays(d, 1)); }} />
                  <DateField label={t('Çıkış')} value={stayOut} minimumDate={addDays(stayIn, 1)} onChange={(d) => { edit(); setStayOut(d); }} />
                  {exactError ? <Text style={[type.bodyMd, { color: color.error }]}>{exactError}</Text> : null}
                </View>
              ) : null}
              <View style={s.fieldRow}>
                <MaterialCommunityIcons name="account-outline" size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
                <View style={{ flex: 1 }}><Stepper label={t('Yetişkin')} value={adults} min={Math.max(PLAN_MIN_ADULTS, infantAges.length)} max={PLAN_MAX_ADULTS} onChange={(n) => {
                  edit(); setAdults(n);
                  const lim = planPartyLimits(n);
                  setChildAges((a) => a.slice(0, lim.children)); setInfantAges((a) => a.slice(0, lim.infants));
                }} /></View>
              </View>
              <Stepper label={t(PLAN_CHILD_LABEL)} value={childAges.length} min={0} max={limits.children} onChange={(n) => { edit(); setChildAges((a) => resizeAges(a, n, NEW_CHILD_AGE)); }} />
              {childAges.map((a, i) => (
                <Stepper key={`c${i}`} label={childAgeLabel(i, t)} value={a} min={2} max={17} onChange={(n) => { edit(); setChildAges((cur) => cur.map((x, j) => (j === i ? n : x))); }} />
              ))}
              <Stepper label={t(PLAN_INFANT_LABEL)} value={infantAges.length} min={0} max={limits.infants} onChange={(n) => { edit(); setInfantAges((a) => resizeAges(a, n, NEW_INFANT_AGE)); }} />
              {infantAges.map((a, i) => (
                <Stepper key={`i${i}`} label={infantAgeLabel(i, t)} value={a} min={0} max={1} onChange={(n) => { edit(); setInfantAges((cur) => cur.map((x, j) => (j === i ? n : x))); }} />
              ))}
              {showChildFareHint(childAges.length, infantAges.length) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]} testID="child-fare-hint">{t(CHILD_FARE_HINT)}</Text> : null}
              <Stepper label={t('Oda')} value={rooms} min={1} max={Math.min(MAX_PLAN_ROOMS, adults)} onChange={(n) => { edit(); setRooms(n); }} />
              <FieldRow icon="cash" label={t('Bütçe (bir gece, bütün odalar ve kişiler için)')} value={t(PLAN_BUDGETS.find((o) => o.key === budgetChoice)?.label ?? '')} onPress={() => setSheet('budget')} />
              <TripHint visible={prefill.filled} onClear={clearPrefill} />
              <Button title={t('Tatil planla')} onPress={() => show()} />
              <Text style={[type.bodyMd, { color: color.onSurfaceVariant, textAlign: 'center' }]}>{t('Otel, ulaşım ve araç tek sepette')}</Text>
              <TripIdeasPanel adults={adults} childAges={childAges} infantAges={infantAges} onAdultsChange={(n) => {
                edit(); setAdults(n);
                const lim = planPartyLimits(n);
                setChildAges((a) => a.slice(0, lim.children)); setInfantAges((a) => a.slice(0, lim.infants));
              }} />
              </View>
              <PopularCities cards={cities} onPick={pickCity} />
            </View>
            {sheet === 'when' ? <OptionSheet<PlanWindowChoice | 'EXACT'> title={t('Ne zaman')} options={[...PLAN_WINDOWS.map((o) => ({ key: o.key as PlanWindowChoice | 'EXACT', label: t(o.label) })), { key: 'EXACT', label: t('Tarihler belli') }]}
              value={exact ? 'EXACT' : windowChoice} onPick={(k) => { if (k === 'EXACT') setExact(true); else { setExact(false); setWindowChoice(k); } }} onClose={() => setSheet(null)} /> : null}
            {sheet === 'budget' ? <OptionSheet title={t('Bütçe (bir gece, bütün odalar ve kişiler için)')} options={PLAN_BUDGETS.map((o) => ({ ...o, label: t(o.label) }))} value={budgetChoice} onPick={setBudgetChoice} onClose={() => setSheet(null)} /> : null}
          </>
        ) : (
          <>
            <View accessibilityRole="radiogroup" style={s.sortRow}>
              {SORTS.map((o) => {
                const on = o.key === sort;
                return (
                  <Pressable key={o.key} accessibilityRole="radio" accessibilityLabel={t('Sırala: {label}', { label: t(o.label) })} accessibilityState={{ selected: on, checked: on }}
                    onPress={() => changeSort(o.key)} style={[s.sortChip, on && s.sortChipOn]}>
                    <Text textBreakStrategy="simple" numberOfLines={1} style={[type.labelLg, { color: on ? color.onPrimary : color.onSurface }]}>{t(o.label)}</Text>
                  </Pressable>
                );
              })}
            </View>
            <AmenityFilterButton value={amenities} onChange={setAmenities} />
            {(() => {
              const card = (h: HotelDiscoveryItem) => <DiscoverCard key={h.id} h={h} rooms={search.rooms} onPress={() => router.push(`/plan/hotel/${h.id}?${planHotelQuery(search.adults, search.party, {}, search.rooms)}${search.stay ? `&checkIn=${search.stay.checkIn}&checkOut=${search.stay.checkOut}` : ''}${amenities.length ? `&amenities=${encodeURIComponent(amenityParam(amenities))}` : ''}` as Href)} />;
              const split = splitByArea(items, search.area);
              if (!split || items.length === 0) return items.map(card);
              return (
                <>
                  {split.inside.length > 0
                    ? <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{areaHeading(split.area, split.inside.length)}</Text>
                    : <Muted>{areaEmptyText(split.area, search.city)}</Muted>}
                  {split.inside.map(card)}
                  {split.inside.length > 0 && split.others.length > 0
                    ? <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{othersHeading(search.city)}</Text> : null}
                  {split.others.map(card)}
                </>
              );
            })()}
            <FavouriteError />
            {loading ? <ActivityIndicator accessibilityLabel={t('Yükleniyor')} color={color.primary} style={{ padding: space.lg }} /> : null}
            {error ? (
              <View style={{ gap: space.sm }}>
                <ErrorBanner message={error} />
                <Button title={t('Tekrar dene')} kind="secondary" onPress={() => load(search, sort, results ? Math.ceil(items.length / PLAN_PAGE_SIZE) : 0)} />
              </View>
            ) : null}
            {!loading && !error && results && items.length === 0 && amenities.length > 0 ? <AmenityEmpty codes={amenities} onClear={() => setAmenities([])} /> : null}
            {!loading && !error && results && items.length === 0 && amenities.length === 0 ? (() => {
              const more = nextRooms(search.rooms, search.adults, planPeople(search.party));
              return (
                <View style={{ gap: space.sm }}>
                  <Muted>{more && !search.maxPrice ? plannerNoRoomsText(search.rooms, t) : emptyText(search.maxPrice, t)}</Muted>
                  {more ? <Button title={searchWithRoomsText(more, t)} kind="secondary" onPress={() => { void show(undefined, more); }} /> : null}
                </View>
              );
            })() : null}
            {!loading && !error && hasMore ? (
              <Button title={t('Daha fazla otel')} kind="secondary" onPress={() => load(search, sort, Math.ceil(items.length / PLAN_PAGE_SIZE))} />
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function FieldRow({ icon, label, value, onPress }: { icon: React.ComponentProps<typeof MaterialCommunityIcons>['name']; label: string; value: string; onPress: () => void }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress} style={s.fieldRow}>
      <MaterialCommunityIcons name={icon} size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
      <View style={{ flex: 1 }}>
        <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{label}</Text>
        <Text style={[type.titleMd, { color: color.onSurface }]}>{value}</Text>
      </View>
      <MaterialCommunityIcons name="chevron-down" size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
    </Pressable>
  );
}

/** persona y9: the card shows the cheapest single night of 30 days, the hotel screen the average of the chosen stay; the detail says so. */
function DiscoverCard({ h, onPress, rooms }: { h: HotelDiscoveryItem; onPress: () => void; rooms: number }) {
  const { t, locale } = useT();
  const from = locale === 'tr-TR' ? money(h.fromPrice.amount, h.fromPrice.currency)
    : new Intl.NumberFormat(locale, { style: 'currency', currency: h.fromPrice.currency, currencyDisplay: 'narrowSymbol' }).format(h.fromPrice.amount);
  const price = rooms >= 2 ? t("{count} oda, gecelik {price}'den başlayan", { count: rooms, price: from }) : t("Gecelik {price}'den başlayan", { price: from });
  const label = rooms >= 2
    ? t("{name}, {city}, {count} oda, gecelik {price}'den başlayan", { name: h.name, city: h.city, count: rooms, price: from })
    : t("{name}, {city}, gecelik {price}'den başlayan", { name: h.name, city: h.city, price: from });
  return (
    <HotelPhotoCard hotelId={h.id} cover={hotelCoverUrl(API_URL, h)} coverCredit={h.coverCredit} name={h.name} place={h.city} starRating={h.starRating}
      scoreText={scoreText(h.averageScore, h.reviewCount)} price={price}
      detail={`${t('En uygun gece: {date} · {count} müsait gece', { date: ddMM(h.fromDate), count: h.availableNights })}\n${t('Önümüzdeki 30 günün en ucuz tek gecesi. Tarihleri seçince konaklamanın gecelik ortalaması gösterilir.')}`} detailMono
      accessibilityLabel={label} onPress={onPress} returnTo="/plan" />
  );
}

const makeStyles = ({ color, radius, card, shadow }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.lg },
  homeContent: { paddingBottom: space.xxl },
  // The search field overlaps the bottom of the hero photo band.
  homeBody: { paddingHorizontal: space.xl, marginTop: -30, gap: space.xxl },
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.md, ...shadow },
  fieldRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  whenRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sortRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  // flexShrink 0: a chip never narrows to fit the row (Android cut "1.500 TL'ye kadar"); the row wraps instead.
  sortChip: { flexShrink: 0, minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, paddingHorizontal: space.lg, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: color.surfaceContainer, borderWidth: 1, borderColor: color.outlineVariant },
  sortChipOn: { backgroundColor: color.primary, borderColor: color.primary },
});

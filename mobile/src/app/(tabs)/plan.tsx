import { useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useRouter, type Href } from 'expo-router';
import { useBackToForm } from '@/features/nav/useBackToForm';
import { API_URL } from '@/config';
import { ApiError, type HotelDiscoveryItem } from '@/api';
import { PlaceField } from '@/components/PlaceField';
import { hotelCitySuggestions } from '@/features/places/api';
import { resolvePlace, type Suggestion } from '@/features/places/fold';
import { discoverHotels, hotelCoverUrl, type DiscoverSort } from '@/features/hotels/api';
import { setReturnTo } from '@/features/auth/gate';
import { FavouriteError, HeartButton } from '@/features/favourites/HeartButton';
import { usePlan } from '@/features/plan/PlanContext';
import { ddMM, budgetMaxPrice, budgetSubtitle, emptyText, PLAN_BUDGETS, PLAN_MAX_ADULTS, PLAN_MIN_ADULTS, PLAN_PAGE_SIZE, PLAN_WINDOWS, planWindow, windowEnd, type PlanWindow, type PlanBudgetChoice, type PlanWindowChoice } from '@/features/plan/plan';
import { PopularCities, usePopularCities } from '@/features/plan/PopularCities';
import { homeGreeting, pickFeatured, pickHero } from '@/features/plan/home';
import { OptionSheet } from '@/components/OptionSheet';
import type { Mode } from '@/components/SearchHeader';
import { HomeHero } from '@/components/home/HomeHero';
import { FeaturedCity, ProductButtons } from '@/components/home/HomeSections';
import { useAuth } from '@/features/auth/AuthContext';
import { useCart } from '@/features/cart/CartContext';
import { scoreText } from '@/features/reviews/api';
import { money } from '@/features/format';
import { AppHeader } from '@/components/AppHeader';
import { PhotoFallback } from '@/components/PhotoFallback';
import { CoverCredit } from '@/components/CoverCredit';
import { Stepper } from '@/components/Stepper';
import { Button, ErrorBanner, Muted } from '@/components/ui';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

const SORTS: { key: DiscoverSort; label: string }[] = [
  { key: 'price', label: 'Fiyat' },
  { key: 'rating', label: 'Puan' },
  { key: 'stars', label: 'Yıldız' },
];

type Search = { city: string; adults: number; window: PlanWindow; maxPrice: number | null };
type Results = { items: HotelDiscoveryItem[]; total: number | null; lastPageSize: number };

/**
 * Ana Sayfa (D103, PHOTO-LED-DESIGN-CONTRACT 2.1) and the guided planner: step 1 (city + adults, the Tatil form on the
 * home) and step 2 (hotels with free rooms in the next 30 days).
 */
export default function Plan() {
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
  const [search, setSearch] = useState<Search | null>(null);
  const [windowChoice, setWindowChoice] = useState<PlanWindowChoice>('NOW');
  const [budgetChoice, setBudgetChoice] = useState<PlanBudgetChoice>('ANY');
  const [showResults, setShowResults] = useState(false);
  const [sort, setSort] = useState<DiscoverSort>('price');
  const [results, setResults] = useState<Results | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | 'when' | 'budget'>(null);
  const seq = useRef(0);

  async function load(q: Search, by: DiscoverSort, page: number) {
    const id = ++seq.current;
    setLoading(true); setError(null);
    if (page === 0) setResults(null);
    try {
      const r = await discoverHotels({ city: q.city, adults: q.adults, page, size: PLAN_PAGE_SIZE, sort: by, from: q.window.from, days: q.window.days, maxPrice: q.maxPrice ?? undefined });
      if (id !== seq.current) return;
      setResults((cur) => ({ items: page === 0 || !cur ? r.items : [...cur.items, ...r.items], total: r.total, lastPageSize: r.items.length }));
    } catch (e) {
      if (id !== seq.current) return;
      setError(e instanceof ApiError && e.isNetwork ? 'Çevrimdışısınız. Fiyat ve müsaitlik için internet bağlantısı gerekir.' : e instanceof Error ? e.message : 'Oteller yüklenemedi');
    } finally { if (id === seq.current) setLoading(false); }
  }

  const show = async (forced?: Suggestion) => {
    const picked = forced ?? await resolvePlace(city, citySel, hotelCitySuggestions);
    // The city field sits on top of the home, scroll back so the error is seen.
    if (!picked) { setCityError('Tatil şehri seçin'); scrollRef.current?.scrollTo({ y: 0, animated: true }); return; }
    setCitySel(picked); setCity(picked.title); setCityError(undefined);
    const q: Search = { city: picked.value, adults, window: planWindow(windowChoice), maxPrice: budgetMaxPrice(budgetChoice) };
    startPlan(q.city, q.adults, q.window.from, q.maxPrice);
    setShowResults(true);
    if (!search || search.city !== q.city || search.adults !== q.adults || search.window.from !== q.window.from || search.maxPrice !== q.maxPrice || !results) {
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
        <AppHeader title={`${search.city} otelleri`} subtitle={`${ddMM(search.window.from)} - ${ddMM(windowEnd(search.window))} · ${search.adults} yetişkin${budgetSubtitle(search.maxPrice)}`} onBack={() => setShowResults(false)} />
      ) : null}
      <ScrollView ref={scrollRef} style={s.root} contentContainerStyle={!showResults || !search ? s.homeContent : s.content} keyboardShouldPersistTaps="handled">
        {!showResults || !search ? (
          <>
            <HomeHero greeting={homeGreeting(user as { firstName?: string } | null)} cartCount={cartItems.length} onCart={openCart}
              onLogin={user ? undefined : login}
              photo={hero?.cover ? { uri: hero.cover, credit: hero.credit } : null} />
            <View style={s.homeBody} onLayout={(e) => { bodyY.current = e.nativeEvent.layout.y; }}>
              {/* Overlaps the photo band; picking a city starts the Tatil flow with the form's when/who/budget. */}
              <PlaceField variant="hero" recentKind="hotelCity" label="Nereye" placeholder="Tatil şehri arayın, örn. Antalya" required value={city} selected={citySel} error={cityError}
                fetchSuggestions={hotelCitySuggestions}
                onChangeText={(t) => { setCity(t); setCitySel(null); setCityError(undefined); }}
                onSelect={(sg) => { setCity(sg.title); setCitySel(sg); setCityError(undefined); void show(sg); }} />
              <ProductButtons onPick={pickProduct} />
              {featured ? <FeaturedCity city={featured} onPress={() => pickCity(featured)} /> : null}
              {/* No promo card: there is no campaign API yet (D103 1.4, no fake promotions). */}
              <View style={s.card} onLayout={(e) => { formY.current = e.nativeEvent.layout.y; }}>
              <Text accessibilityRole="header" style={[type.headlineMd, { color: color.onSurface }]}>Tatil planla</Text>
              <FieldRow icon="calendar-blank-outline" label="Ne zaman" value={PLAN_WINDOWS.find((o) => o.key === windowChoice)?.label ?? ''} onPress={() => setSheet('when')} />
              <View style={s.fieldRow}>
                <MaterialCommunityIcons name="account-outline" size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
                <View style={{ flex: 1 }}><Stepper label="Kişi" value={adults} min={PLAN_MIN_ADULTS} max={PLAN_MAX_ADULTS} onChange={setAdults} /></View>
              </View>
              <FieldRow icon="cash" label="Gecelik bütçe" value={PLAN_BUDGETS.find((o) => o.key === budgetChoice)?.label ?? ''} onPress={() => setSheet('budget')} />
              <Button title="Tatil planla" onPress={() => show()} />
              <Text style={[type.bodyMd, { color: color.onSurfaceVariant, textAlign: 'center' }]}>Otel, ulaşım ve araç tek sepette</Text>
              </View>
              <PopularCities cards={cities} onPick={pickCity} />
            </View>
            {sheet === 'when' ? <OptionSheet title="Ne zaman" options={PLAN_WINDOWS} value={windowChoice} onPick={setWindowChoice} onClose={() => setSheet(null)} /> : null}
            {sheet === 'budget' ? <OptionSheet title="Gecelik bütçe" options={PLAN_BUDGETS} value={budgetChoice} onPick={setBudgetChoice} onClose={() => setSheet(null)} /> : null}
          </>
        ) : (
          <>
            <View accessibilityRole="radiogroup" style={s.sortRow}>
              {SORTS.map((o) => {
                const on = o.key === sort;
                return (
                  <Pressable key={o.key} accessibilityRole="radio" accessibilityLabel={`Sırala: ${o.label}`} accessibilityState={{ selected: on, checked: on }}
                    onPress={() => changeSort(o.key)} style={[s.sortChip, on && s.sortChipOn]}>
                    <Text textBreakStrategy="simple" numberOfLines={1} style={[type.labelLg, { color: on ? color.onPrimary : color.onSurface }]}>{o.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {items.map((h) => <DiscoverCard key={h.id} h={h} onPress={() => router.push(`/plan/hotel/${h.id}?adults=${search.adults}` as Href)} />)}
            <FavouriteError />
            {loading ? <ActivityIndicator accessibilityLabel="Yükleniyor" color={color.primary} style={{ padding: space.lg }} /> : null}
            {error ? (
              <View style={{ gap: space.sm }}>
                <ErrorBanner message={error} />
                <Button title="Tekrar dene" kind="secondary" onPress={() => load(search, sort, results ? Math.ceil(items.length / PLAN_PAGE_SIZE) : 0)} />
              </View>
            ) : null}
            {!loading && !error && results && items.length === 0 ? <Muted>{emptyText(search.maxPrice)}</Muted> : null}
            {!loading && !error && hasMore ? (
              <Button title="Daha fazla otel" kind="secondary" onPress={() => load(search, sort, Math.ceil(items.length / PLAN_PAGE_SIZE))} />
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

function DiscoverCard({ h, onPress }: { h: HotelDiscoveryItem; onPress: () => void }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const cover = hotelCoverUrl(API_URL, h);
  const score = scoreText(h.averageScore, h.reviewCount);
  const stars = Math.max(0, Math.min(5, Math.round(h.starRating)));
  const from = money(h.fromPrice.amount, h.fromPrice.currency);
  return (
    <View>
    <Pressable accessibilityRole="button" accessibilityLabel={`${h.name}, ${h.city}, gecelik ${from}'den başlayan`} onPress={onPress} style={s.result}>
      {cover ? <Image source={{ uri: cover }} accessibilityLabel={h.name} contentFit="cover" style={s.cover} /> : <PhotoFallback style={s.cover} />}
      {cover ? <CoverCredit credit={h.coverCredit} /> : null}
      <View style={s.resultBody}>
        <View style={s.metaRow}>
          <View accessible accessibilityLabel={`${stars} yıldız`} style={s.starBox}>
            <MaterialCommunityIcons name="star" size={16} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={[type.labelLg, { color: color.primary }]}>{`${stars} yıldız`}</Text>
          </View>
          {score ? <View style={s.chip}><Text style={[type.monoSm, { color: color.onSurface }]}>{score}</Text></View> : null}
        </View>
        <Text numberOfLines={2} style={[type.headlineMd, { color: color.onSurface }]}>{h.name}</Text>
        <Text numberOfLines={1} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{h.city}</Text>
        <Text style={[type.titleMd, { color: color.onSurface }]}>{`Gecelik ${from}'den başlayan`}</Text>
        <Text style={[type.monoSm, { color: color.onSurfaceVariant }]}>{`En uygun gece: ${ddMM(h.fromDate)} · ${h.availableNights} müsait gece`}</Text>
      </View>
    </Pressable>
    <HeartButton hotelId={h.id} returnTo="/plan" floating />
    </View>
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
  result: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, overflow: 'hidden', minHeight: MIN_TOUCH },
  cover: { width: '100%', aspectRatio: 16 / 9, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  resultBody: { padding: space.lg, gap: space.xs },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  starBox: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  chip: { backgroundColor: color.surfaceContainer, borderRadius: radius.full, paddingHorizontal: space.sm, paddingVertical: space.xs },
});

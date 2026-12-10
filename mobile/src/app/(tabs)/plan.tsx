import { useRef, useState } from 'react';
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
import { PopularCities } from '@/features/plan/PopularCities';
import { OptionSheet } from '@/components/OptionSheet';
import { SearchCard, SearchHeader } from '@/components/SearchHeader';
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

/** Guided planner, step 1 (city + adults) and step 2 (hotels with free rooms in the next 30 days). */
export default function Plan() {
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { startPlan } = usePlan();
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
    if (!picked) { setCityError('Tatil şehri seçin'); return; }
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
  useBackToForm(showResults && !!search, () => setShowResults(false));

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {showResults && search ? (
        <AppHeader title={`${search.city} otelleri`} subtitle={`${ddMM(search.window.from)} - ${ddMM(windowEnd(search.window))} · ${search.adults} yetişkin${budgetSubtitle(search.maxPrice)}`} onBack={() => setShowResults(false)} />
      ) : (
        <SearchHeader active="plan" onLogin={login} />
      )}
      <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {!showResults || !search ? (
          <>
            <SearchCard>
              <PlaceField recentKind="hotelCity" label="Nereye" placeholder="Şehir yazın, örn. Antalya" required value={city} selected={citySel} error={cityError}
                fetchSuggestions={hotelCitySuggestions}
                onChangeText={(t) => { setCity(t); setCitySel(null); setCityError(undefined); }}
                onSelect={(sg) => { setCity(sg.title); setCitySel(sg); setCityError(undefined); }} />
              <FieldRow icon="calendar-blank-outline" label="Ne zaman" value={PLAN_WINDOWS.find((o) => o.key === windowChoice)?.label ?? ''} onPress={() => setSheet('when')} />
              <View style={s.fieldRow}>
                <MaterialCommunityIcons name="account-outline" size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
                <View style={{ flex: 1 }}><Stepper label="Kişi" value={adults} min={PLAN_MIN_ADULTS} max={PLAN_MAX_ADULTS} onChange={setAdults} /></View>
              </View>
              <FieldRow icon="cash" label="Gecelik bütçe" value={PLAN_BUDGETS.find((o) => o.key === budgetChoice)?.label ?? ''} onPress={() => setSheet('budget')} />
              <Button title="Tatil planla" onPress={() => show()} />
              <Text style={[type.bodyMd, { color: color.onSurfaceVariant, textAlign: 'center' }]}>Otel, ulaşım ve araç tek sepette</Text>
            </SearchCard>
            <PopularCities onPick={(c) => { const sg: Suggestion = { key: c.value, title: c.title, value: c.value }; setCity(c.title); setCitySel(sg); setCityError(undefined); void show(sg); }} />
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

const makeStyles = ({ color, radius, card }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.lg },
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.md },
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

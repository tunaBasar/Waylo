import { countryLabel } from '@/features/places/country';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { API_URL } from '@/config';
import { Stack, useRouter } from 'expo-router';
import { PlaceField } from '@/components/PlaceField';
import { hotelCitySuggestions } from '@/features/places/api';
import { resolvePlace, type Suggestion } from '@/features/places/fold';
import type { Hotel, StayQuery } from '@/api';
import { discoverHotels, hotelCoverUrl, hotelsApi, stayQueryString } from '@/features/hotels/api';
import { LANDING_QUERY, LANDING_STAY_TEXT, landingCardLabel, landingPriceText } from '@/features/hotels/landing';
import { useAsync } from '@/features/useAsync';
import { useAuth } from '@/features/auth/AuthContext';
import { setReturnTo } from '@/features/auth/gate';
import { FavouriteError, HeartButton } from '@/features/favourites/HeartButton';
import { AsyncView, Button, ErrorBanner } from '@/components/ui';
import { GuestLoginPill } from '@/components/GuestLoginPill';
import { AppHeader } from '@/components/AppHeader';
import { ModeTabs } from '@/components/ModeTabs';
import { PhotoFallback } from '@/components/PhotoFallback';
import { CoverCredit } from '@/components/CoverCredit';
import { DateField } from '@/components/DateField';
import { Stepper } from '@/components/Stepper';
import { addDays, fmtDate, isoDate, istanbulToday, parseIsoDate, validateStayDates } from '@/features/dates';
import { MAX_ADULTS_PER_ROOM, MAX_CHILD_AGE, MAX_CHILDREN, MAX_ROOMS, clampInt, resizeChildren } from '@/features/hotels/guests';
import { RecentSearches } from '@/components/RecentSearches';
import { chipLabel, chipText, type HotelRecent } from '@/features/recent/helpers';
import { useRecent } from '@/features/recent/useRecent';
import { recentHotelLabel } from '@/features/recentHotels/helpers';
import { useRecentHotels } from '@/features/recentHotels/useRecentHotels';
import { resultPriceInfo } from '@/features/hotels/resultPrice';
import { applyHotelFilters, DEFAULT_HOTEL_FILTERS, hotelFilterCounts, type HotelFilters } from '@/features/hotels/filters';
import { HotelFilterBar, ResultSummary } from '@/components/ResultFilterBar';
import { scoreText } from '@/features/reviews/api';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

function stayDate(iso: string) {
  const d = parseIsoDate(iso);
  return d ? fmtDate(d) : iso;
}

export default function Hotels() {
  const router = useRouter();
  const { user } = useAuth();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const [city, setCity] = useState('');
  const [citySel, setCitySel] = useState<Suggestion | null>(null);
  const [cityError, setCityError] = useState<string | undefined>(undefined);
  const [checkIn, setCheckIn] = useState(() => addDays(istanbulToday(), 7));
  const [checkOut, setCheckOut] = useState(() => addDays(istanbulToday(), 9));
  const [rooms, setRooms] = useState(1);
  const [adults, setAdults] = useState(2);
  const [ages, setAges] = useState<number[]>([]);
  const [guestsOpen, setGuestsOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [query, setQuery] = useState<StayQuery | null>(null);
  const [searchCity, setSearchCity] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [filters, setFilters] = useState<HotelFilters>(DEFAULT_HOTEL_FILTERS);
  const state = useAsync(() => (query ? hotelsApi.search(query, searchCity) : Promise.resolve([] as Hotel[])), [query, searchCity], query !== null);

  const landing = useAsync(() => discoverHotels(LANDING_QUERY), []);
  const landingItems = landing.data?.items ?? [];
  const recent = useRecent('hotel');
  const recentHotels = useRecentHotels();
  const runSearch = (cityValue: string, cin: Date, cout: Date, nRooms: number, nAdults: number, nAges: number[]) => {
    const err = validateStayDates(isoDate(cin), isoDate(cout));
    setFormError(err);
    if (err) return;
    setSearchCity(cityValue);
    setFilters(DEFAULT_HOTEL_FILTERS);
    setQuery({ checkIn: isoDate(cin), checkOut: isoDate(cout), rooms: nRooms, adults: nAdults, childrenAges: nAges });
    setCollapsed(true);
    recent.add({ city: cityValue, checkIn: isoDate(cin), checkOut: isoDate(cout), rooms: nRooms, adults: nAdults, childrenAges: nAges });
  };
  const search = async () => {
    const picked = await resolvePlace(city, citySel, hotelCitySuggestions);
    if (!picked) { setCityError('Şehir seçin'); return; }
    setCitySel(picked); setCityError(undefined);
    runSearch(picked.value, checkIn, checkOut, rooms, adults, ages);
  };
  const pickRecent = (e: HotelRecent) => {
    const cin = parseIsoDate(e.checkIn);
    const cout = parseIsoDate(e.checkOut);
    if (!cin || !cout) return;
    setCity(e.city); setCitySel({ key: e.city, title: e.city, value: e.city }); setCityError(undefined);
    setCheckIn(cin); setCheckOut(cout); setRooms(e.rooms); setAdults(e.adults); setAges(e.childrenAges);
    runSearch(e.city, cin, cout, e.rooms, e.adults, e.childrenAges);
  };
  const login = () => { setReturnTo('/hotels'); router.navigate('/(auth)/login'); };
  const showForm = !(query && collapsed);
  const guestsText = `${rooms} oda · ${adults} yetişkin · ${ages.length} çocuk${ages.length ? ` (${ages.join(', ')} yaş)` : ''}`;

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {showForm || !query ? (
        <AppHeader title="Waylo" right={user ? undefined : <GuestLoginPill onPress={login} />} />
      ) : (
        <AppHeader
          title={searchCity ? `${searchCity} otelleri` : 'Oteller'}
          subtitle={`${stayDate(query.checkIn)} - ${stayDate(query.checkOut)} · ${query.rooms} oda, ${query.adults} yetişkin${query.childrenAges.length ? `, ${query.childrenAges.length} çocuk` : ''}`}
          onBack={() => setCollapsed(false)}
        />
      )}
      {showForm ? <ModeTabs active="hotels" /> : null}
      <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {showForm ? (
          <>
            <View style={{ gap: space.xs }}>
              <Text accessibilityRole="header" style={[type.headlineLg, { color: color.onSurface }]}>Yolculuğunuzu tek yerden planlayın</Text>
              <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>Üye olmadan otel, uçuş, araç ve otobüs seferlerini arayabilirsiniz.</Text>
            </View>
            <View style={s.card}>
              <PlaceField label="Şehir" placeholder="Şehir yazın, örn. Ankara" required value={city} selected={citySel} error={cityError}
                fetchSuggestions={hotelCitySuggestions}
                onChangeText={(t) => { setCity(t); setCitySel(null); setCityError(undefined); }}
                onSelect={(sg) => { setCity(sg.title); setCitySel(sg); setCityError(undefined); }} />
              <View style={s.row}>
                <View style={s.half}>
                  <DateField label="Giriş" value={checkIn} minimumDate={istanbulToday()} onChange={(d) => {
                    setCheckIn(d);
                    if (checkOut <= d) setCheckOut(addDays(d, 1));
                  }} />
                </View>
                <View style={s.half}>
                  <DateField label="Çıkış" value={checkOut} minimumDate={addDays(checkIn, 1)} onChange={setCheckOut} />
                </View>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Misafirler: ${guestsText}`} accessibilityState={{ expanded: guestsOpen }} onPress={() => setGuestsOpen((v) => !v)} style={s.guests}>
                <MaterialCommunityIcons name="account-multiple-outline" size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
                <Text style={[type.bodyLg, { color: color.onSurface, flex: 1 }]}>{guestsText}</Text>
                <MaterialCommunityIcons name={guestsOpen ? 'chevron-up' : 'chevron-down'} size={22} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
              </Pressable>
              {guestsOpen ? (
                <View style={s.steppers}>
                  <Stepper label="Oda" value={rooms} min={1} max={MAX_ROOMS} onChange={(n) => { setRooms(n); setAdults((a) => Math.max(a, n)); }} />
                  <Stepper label="Yetişkin" value={adults} min={rooms} max={rooms * MAX_ADULTS_PER_ROOM} onChange={setAdults} />
                  <Stepper label="Çocuk" value={ages.length} min={0} max={MAX_CHILDREN} onChange={(n) => setAges((a) => resizeChildren(a, n))} />
                  {ages.map((a, i) => (
                    <Stepper key={i} label={`Çocuk ${i + 1} yaşı`} value={a} min={0} max={MAX_CHILD_AGE} onChange={(n) => setAges((cur) => cur.map((x, j) => (j === i ? clampInt(n, 0, MAX_CHILD_AGE) : x)))} />
                  ))}
                </View>
              ) : null}
              <ErrorBanner message={formError} />
              <Button title="Ara" onPress={search} />
            </View>
            <RecentSearches items={recent.items} text={(e) => chipText('hotel', e)} label={(e) => chipLabel('hotel', e)} onPick={pickRecent} onClear={recent.clear} />
            {recentHotels.length > 0 ? (
              <View style={s.recentHotels}>
                <Text accessibilityRole="header" style={[type.labelSm, { color: color.onSurfaceVariant }]}>Son baktığın oteller</Text>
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
            {landing.loading ? (
              <ActivityIndicator accessibilityLabel="Satıştaki oteller yükleniyor" color={color.onSurfaceVariant} />
            ) : !landing.error && landingItems.length > 0 ? (
              <View style={s.landing}>
                <Text accessibilityRole="header" style={[type.headlineMd, { color: color.onSurface }]}>Satıştaki oteller</Text>
                {landingItems.map((h) => {
                  const cover = hotelCoverUrl(API_URL, h);
                  const score = scoreText(h.averageScore, h.reviewCount);
                  const stars = Math.max(0, Math.min(5, Math.round(h.starRating)));
                  return (
                    <View key={h.id}>
                    <Pressable accessibilityRole="button" accessibilityLabel={landingCardLabel(h)} onPress={() => router.push(`/hotel/${h.id}?${stayQueryString({ checkIn: isoDate(checkIn), checkOut: isoDate(checkOut), rooms, adults, childrenAges: ages })}`)} style={s.result}>
                      {cover ? (
                        <Image source={{ uri: cover }} accessibilityLabel={h.name} contentFit="cover" style={s.cover} />
                      ) : (
                        <PhotoFallback style={s.cover} />
                      )}
                      {cover ? <CoverCredit credit={h.coverCredit} /> : null}
                      <View style={s.resultBody}>
                        <Text numberOfLines={2} style={[type.headlineMd, { color: color.onSurface }]}>{h.name}</Text>
                        <View style={s.metaRow}>
                          <Text numberOfLines={1} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${h.city}, ${stars} yıldız`}</Text>
                          {score ? (
                            <View style={s.chip}><Text style={[type.monoSm, { color: color.onSurface }]}>{score}</Text></View>
                          ) : null}
                        </View>
                        <Text style={[type.bodyMd, { color: color.onSurface, fontWeight: '700' }]}>{landingPriceText(h.fromPrice)}</Text>
                        <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{LANDING_STAY_TEXT}</Text>
                      </View>
                    </Pressable>
                    <HeartButton hotelId={h.id} returnTo="/hotels" floating />
                    </View>
                  );
                })}
              </View>
            ) : null}
          </>
        ) : null}
        {query && !showForm && (
          <AsyncView<Hotel[]> state={state} isEmpty={(d) => d.length === 0} emptyText="Bu tarihlerde uygun otel bulunamadı.">
            {(hotels) => (
              <>
                <HotelFilterBar value={filters} onChange={setFilters} counts={hotelFilterCounts(hotels)} />
                {(() => {
                  const shown = applyHotelFilters(hotels, filters);
                  return (
                    <>
                <ResultSummary kind="hotel" total={hotels.length} shown={shown.length} onClear={() => setFilters({ ...DEFAULT_HOTEL_FILTERS, sort: filters.sort })} />
                {shown.map((h) => {
                  const cover = hotelCoverUrl(API_URL, h);
                  const score = scoreText(h.averageScore, h.reviewCount);
                  const stars = Math.max(0, Math.min(5, Math.round(h.starRating)));
                  const price = resultPriceInfo(h.cheapestOffer, query.checkIn);
                  return (
                    <View key={h.id}>
                    <Pressable accessibilityRole="button" accessibilityLabel={price ? `${h.name}, ${h.city}, ${price.line}, ${price.badges.join(', ')}` : `${h.name}, ${h.city}`} onPress={() => router.push(`/hotel/${h.id}?${stayQueryString(query)}`)} style={s.result}>
                      {cover ? (
                        <Image source={{ uri: cover }} accessibilityLabel={h.name} contentFit="cover" style={s.cover} />
                      ) : (
                        <PhotoFallback style={s.cover} />
                      )}
                      {cover ? <CoverCredit credit={h.coverCredit} /> : null}
                      <View style={s.resultBody}>
                        <View style={s.metaRow}>
                          <View accessible accessibilityLabel={`${stars} yıldız`} style={s.starBox}>
                            <MaterialCommunityIcons name="star" size={16} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
                            <Text style={[type.labelLg, { color: color.primary }]}>{`${stars} yıldız`}</Text>
                          </View>
                          {score ? (
                            <View style={s.chip}><Text style={[type.monoSm, { color: color.onSurface }]}>{score}</Text></View>
                          ) : null}
                        </View>
                        <Text numberOfLines={2} style={[type.headlineMd, { color: color.onSurface }]}>{h.name}</Text>
                        <Text numberOfLines={1} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${h.city}, ${countryLabel(h.country)}`}</Text>
                        {price ? (
                          <View style={{ gap: 2 }}>
                            <Text style={[type.bodyMd, { color: color.onSurface }]}>{price.lead} <Text style={{ fontWeight: '700' }}>{price.amount}</Text></Text>
                            <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{price.badges.join(' · ')}</Text>
                          </View>
                        ) : null}
                      </View>
                    </Pressable>
                    <HeartButton hotelId={h.id} returnTo="/hotels" floating />
                    </View>
                  );
                })}
                    </>
                  );
                })()}
                <FavouriteError />
              </>
            )}
          </AsyncView>
        )}
      </ScrollView>
    </View>
  );
}

const makeStyles = ({ color, radius, card }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.lg },
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  row: { flexDirection: 'row', gap: space.md },
  half: { flex: 1 },
  recentHotels: { gap: space.xs },
  landing: { gap: space.md },
  recentHotelsRow: { gap: space.md },
  recentHotelCard: { width: 144, minHeight: MIN_TOUCH, gap: 2 },
  recentHotelCover: { width: 144, height: 96, borderRadius: radius.md },
  guests: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: color.surfaceLowest, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, paddingHorizontal: space.md },
  steppers: { gap: space.md },
  result: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, overflow: 'hidden', minHeight: MIN_TOUCH },
  cover: { width: '100%', aspectRatio: 16 / 9, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  resultBody: { padding: space.lg, gap: space.xs },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  starBox: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  chip: { backgroundColor: color.surfaceContainer, borderRadius: radius.full, paddingHorizontal: space.sm, paddingVertical: space.xs },
});

import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import type { Hotel } from '@/api';
import { API_URL } from '@/config';
import { hotelCoverUrl, hotelsApi, stayQueryString } from '@/features/hotels/api';
import { useAsync } from '@/features/useAsync';
import { addDays, isoDate, istanbulToday } from '@/features/dates';
import { useFavourites } from '@/features/favourites/FavouritesContext';
import { FavouriteError, HeartButton } from '@/features/favourites/HeartButton';
import { EmptyNote } from '@/features/account/AccountUi';
import { AppHeader } from '@/components/AppHeader';
import { AsyncView } from '@/components/ui';
import { PhotoFallback } from '@/components/PhotoFallback';
import { CoverCredit } from '@/components/CoverCredit';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

/** Public hotel data of the favourite ids, newest favourite first. Hotels the catalog no longer returns are skipped. */
async function loadHotels(ids: string[]): Promise<Hotel[]> {
  const rows = await Promise.all(ids.map((id) => hotelsApi.get(id).catch(() => null)));
  return rows.filter((h): h is Hotel => h !== null);
}

/** Favoriler tab (D103 bottom bar). Lives in (tabs), so the /favourites URL and its deep links are unchanged. */
export default function Favourites() {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const router = useRouter();
  const fav = useFavourites();
  const key = fav.ids.join(',');
  // Only reload when the loaded id set grows or the first load finishes: an un-favourited card just disappears.
  const state = useAsync(() => loadHotels(fav.ids), [fav.loading, fav.ids.length === 0], !fav.loading);
  const stay = useMemo(() => stayQueryString({ checkIn: isoDate(addDays(istanbulToday(), 7)), checkOut: isoDate(addDays(istanbulToday(), 9)), rooms: 1, adults: 2, childrenAges: [] }), []);
  const shown = state.data ? state.data.filter((h) => key.split(',').includes(h.id)) : null;
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title="Favorilerim" />
      <ScrollView style={s.root} contentContainerStyle={s.content}>
      <FavouriteError />
      {fav.loading ? <AsyncView<Hotel[]> state={{ ...state, loading: true }} emptyText="">{() => null}</AsyncView> : fav.ids.length === 0 ? (
        <EmptyNote icon="heart-outline" text="Henüz favori oteliniz yok." />
      ) : (
        <AsyncView<Hotel[]> state={{ ...state, data: shown }} isEmpty={(d) => d.length === 0} emptyText="Henüz favori oteliniz yok.">
          {(hotels) => hotels.map((h) => {
            const cover = hotelCoverUrl(API_URL, h);
            const stars = Math.max(0, Math.min(5, Math.round(h.starRating)));
            return (
              <View key={h.id}>
                <Pressable accessibilityRole="button" accessibilityLabel={`${h.name}, ${h.city}`} onPress={() => router.push(`/hotel/${h.id}?${stay}`)} style={s.card}>
                  {cover ? <Image source={{ uri: cover }} accessibilityLabel={h.name} contentFit="cover" style={s.cover} /> : <PhotoFallback style={s.cover} />}
                  {cover ? <CoverCredit credit={h.coverCredit} /> : null}
                  <View style={s.body}>
                    <View accessible accessibilityLabel={`${stars} yıldız`} style={s.stars}>
                      <MaterialCommunityIcons name="star" size={16} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
                      <Text style={[type.labelLg, { color: color.primary }]}>{`${stars} yıldız`}</Text>
                    </View>
                    <Text numberOfLines={2} style={[type.headlineMd, { color: color.onSurface, paddingEnd: space.xxl }]}>{h.name}</Text>
                    <Text numberOfLines={1} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{h.city}</Text>
                  </View>
                </Pressable>
                <HeartButton hotelId={h.id} returnTo="/favourites" floating />
              </View>
            );
          })}
        </AsyncView>
      )}
      </ScrollView>
    </View>
  );
}

const makeStyles = ({ color, radius, card }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.lg },
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, overflow: 'hidden' },
  cover: { width: '100%', height: 160, backgroundColor: color.surfaceLow },
  body: { padding: space.lg, gap: space.xs },
  stars: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});

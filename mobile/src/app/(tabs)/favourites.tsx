import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useRouter, type Href } from 'expo-router';
import type { Hotel } from '@/api';
import { API_URL } from '@/config';
import { hotelCoverUrl, hotelsApi, stayQueryString } from '@/features/hotels/api';
import { useAsync } from '@/features/useAsync';
import { addDays, isoDate, istanbulToday } from '@/features/dates';
import { useFavourites } from '@/features/favourites/FavouritesContext';
import { FavouriteError } from '@/features/favourites/HeartButton';
import { ratingChip } from '@/features/hotel/detail';
import { ExploreHeader } from '@/components/explore/ExploreHeader';
import { HotelPhotoCard, HotelPhotoCardSkeleton } from '@/components/explore/HotelPhotoCard';
import { AsyncView, Button } from '@/components/ui';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** Public hotel data of the favourite ids, newest favourite first. Hotels the catalog no longer returns are skipped. */
async function loadHotels(ids: string[]): Promise<Hotel[]> {
  const rows = await Promise.all(ids.map((id) => hotelsApi.get(id).catch(() => null)));
  return rows.filter((h): h is Hotel => h !== null);
}

/** Favoriler tab (D103 bottom bar). Lives in (tabs), so the /favourites URL and its deep links are unchanged. */
export default function Favourites() {
  const router = useRouter();
  const { t } = useT();
  const s = useStyles(makeStyles);
  const fav = useFavourites();
  const key = fav.ids.join(',');
  // Only reload when the loaded id set grows or the first load finishes: an un-favourited card just disappears.
  const state = useAsync(() => loadHotels(fav.ids), [fav.loading, fav.ids.length === 0], !fav.loading);
  const stay = useMemo(() => stayQueryString({ checkIn: isoDate(addDays(istanbulToday(), 7)), checkOut: isoDate(addDays(istanbulToday(), 9)), rooms: 1, adults: 2, childrenAges: [] }), []);
  const shown = state.data ? state.data.filter((h) => key.split(',').includes(h.id)) : null;
  const empty = <FavouritesEmpty onExplore={() => router.navigate('/hotels' as Href)} />;
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <ExploreHeader title={t('Favorilerim')} />
      <ScrollView style={s.root} contentContainerStyle={s.content}>
      <FavouriteError />
      {fav.loading || (state.loading && !state.data) ? (
        <View accessible accessibilityLabel={t('Favorileriniz yükleniyor')} style={s.content0}>
          <HotelPhotoCardSkeleton />
          <HotelPhotoCardSkeleton />
        </View>
      ) : fav.ids.length === 0 ? (
        empty
      ) : shown && shown.length === 0 && !state.error ? (
        empty
      ) : (
        <AsyncView<Hotel[]> state={{ ...state, data: shown }} isEmpty={(d) => d.length === 0} emptyText={t('Henüz favori oteliniz yok.')}>
          {(hotels) => hotels.map((h) => (
            <HotelPhotoCard key={h.id} hotelId={h.id} cover={hotelCoverUrl(API_URL, h)} coverCredit={h.coverCredit} name={h.name} place={h.city}
              starRating={h.starRating} rating={ratingChip(h.averageScore, h.reviewCount)} noReviews={h.reviewCount === 0}
              accessibilityLabel={t('{name}, {city}', { name: h.name, city: h.city })} returnTo="/favourites" onPress={() => router.push(`/hotel/${h.id}?${stay}`)} />
          ))}
        </AsyncView>
      )}
      </ScrollView>
    </View>
  );
}

/** PHOTO-LED-DESIGN-CONTRACT 7.2 empty state. */
function FavouritesEmpty({ onExplore }: { onExplore: () => void }) {
  const { color, type } = useTheme();
  const { t } = useT();
  const s = useStyles(makeStyles);
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <MaterialCommunityIcons name="heart-outline" size={32} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
      </View>
      <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface, textAlign: 'center' }]}>{t('Henüz favori oteliniz yok.')}</Text>
      <Text style={[type.bodyMd, { color: color.onSurfaceVariant, textAlign: 'center' }]}>{t('Beğendiğiniz otellerin fotoğrafındaki kalbe dokunun, burada listelensin.')}</Text>
      <Button title={t('Otelleri keşfedin')} onPress={onExplore} />
    </View>
  );
}

const makeStyles = ({ color, radius, card, shadow }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.lg },
  content0: { gap: space.lg },
  empty: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.xl, gap: space.md, alignItems: 'stretch', ...shadow },
  emptyIcon: { alignSelf: 'center', width: 64, height: 64, borderRadius: 32, backgroundColor: color.primaryContainer, alignItems: 'center', justifyContent: 'center' },
});

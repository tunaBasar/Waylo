import { StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { useAsync } from '@/features/useAsync';
import { useT } from '@/i18n/LanguageContext';
import { tourApi } from '@/features/tours/api';
import { formatDate, formatTry } from '@/features/tours/tours';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

/**
 * Home and Keşfet: the way to the tours (English tourists did not find them). The next departures of real tours, at most
 * three, and "Tüm turlar". Renders nothing while loading, on an error or when no tour is on sale.
 */
export function TourShelf() {
  const router = useRouter();
  const { color, type } = useTheme();
  const { t, locale } = useT();
  const s = useStyles(makeStyles);
  const state = useAsync(() => tourApi.search('page=0&size=3'), []);
  const items = (state.data?.items ?? []).filter((x) => x.nextDeparture);
  if (state.loading || state.error || items.length === 0) return null;
  return (
    <View style={s.root} testID="tour-shelf">
      <View style={s.head}>
        <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface, flex: 1 }]}>{t('Turlar')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Tüm turlar')} onPress={() => router.push('/turlar' as Href)} style={s.all}>
          <Text style={[type.labelLg, { color: color.primary }]}>{t('Tüm turlar')}</Text>
        </Pressable>
      </View>
      {items.map((x) => {
        const when = t('En yakın kalkış {date}', { date: formatDate(x.nextDeparture, locale) });
        const price = t('Kişi başı {price}\'den başlayan', { price: formatTry(x.priceFrom, locale) });
        return (
          <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`${x.title}, ${when}, ${price}`}
            onPress={() => router.push(`/tur/${x.id}` as Href)} style={s.row}>
            <Text numberOfLines={1} style={[type.titleMd, { color: color.onSurface }]}>{x.title}</Text>
            <Text numberOfLines={1} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${when} · ${price}`}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  root: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  all: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.xs },
  row: { minHeight: MIN_TOUCH, justifyContent: 'center', gap: 2, paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
});

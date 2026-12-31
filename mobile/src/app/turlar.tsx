import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useState } from 'react';
import type { ImageStyle, StyleProp } from 'react-native';
import { Image } from 'expo-image';
import { PhotoFallback } from '@/components/PhotoFallback';
import { Stack, useRouter, type Href } from 'expo-router';
import { AppHeader } from '@/components/AppHeader';
import { AsyncView, Muted } from '@/components/ui';
import { Tap } from '@/components/Tap';
import { useAsync } from '@/features/useAsync';
import { useT } from '@/i18n/LanguageContext';
import { tourApi, tourPhotoSrc } from '@/features/tours/api';
import { durationLabel, formatDate, formatTry, type TourCard } from '@/features/tours/tours';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';

/** DECISIONS-3112 8.3 "Turlar": published package tours of travel agencies. */
/** Cover photo of a tour card; a missing photo or one that does not load shows the shared placeholder (twin of the web list). */
function TourCover({ src, style }: { src: string | null; style: StyleProp<ImageStyle> }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <PhotoFallback style={style as never} />;
  return <Image accessibilityLabel="" source={{ uri: src }} style={style} contentFit="cover" accessible={false} onError={() => setBroken(true)} />;
}

export default function ToursScreen() {
  const router = useRouter();
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  const state = useAsync(() => tourApi.list().then((r) => r.items), []);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/hotels' as Href));
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={t('Turlar')} onBack={back} />
      <ScrollView style={s.root} contentContainerStyle={s.content}>
        <Muted>{t('TÜRSAB üyesi seyahat acentelerinin rehberli paket turları.')}</Muted>
        <AsyncView<TourCard[]> state={state} isEmpty={(d) => d.length === 0} emptyText={t('Şu anda yayında tur yok.')}>
          {(items) => items.map((tour) => {
            const src = tourPhotoSrc(tour.coverUrl);
            const where = t('{city} kalkışlı, {duration}', { city: tour.departureCity, duration: durationLabel(t, tour.days, tour.nights) });
            return (
              <Tap key={tour.id} onPress={() => router.push(`/tur/${tour.id}` as Href)} accessibilityRole="button"
                accessibilityLabel={`${tour.title}, ${where}, ${formatTry(tour.priceFrom, locale)}`} style={s.card}>
                <TourCover src={src} style={s.cover} />
                <View style={s.body}>
                  <Text style={s.title}>{tour.title}</Text>
                  <Muted>{where}</Muted>
                  <Text style={s.price}>{t('Kişi başı {price}\'den başlayan', { price: formatTry(tour.priceFrom, locale) })}</Text>
                  <Muted>{`${tour.nextDeparture ? t('En yakın kalkış {date}', { date: formatDate(tour.nextDeparture, locale) }) : t('Şu anda satışta kalkış yok')}, ${tour.agencyName}`}</Muted>
                </View>
              </Tap>
            );
          })}
        </AsyncView>
      </ScrollView>
    </View>
  );
}

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.lg },
  card: { borderRadius: 12, borderWidth: 1, borderColor: color.outlineVariant, overflow: 'hidden', backgroundColor: color.surfaceLowest },
  cover: { width: '100%', aspectRatio: 4 / 3 },
  body: { padding: space.lg, gap: space.xs },
  title: { ...type.titleMd, color: color.onSurface },
  price: { ...type.bodyMd, color: color.onSurface, fontWeight: '600' },
});

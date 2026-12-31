import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Stack, useRouter, type Href } from 'expo-router';
import { AppHeader } from '@/components/AppHeader';
import { AsyncView, Muted } from '@/components/ui';
import { Tap } from '@/components/Tap';
import { useAsync } from '@/features/useAsync';
import { tourApi, tourPhotoSrc } from '@/features/tours/api';
import { durationText, formatDate, formatTry, type TourCard } from '@/features/tours/tours';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';

/** DECISIONS-3112 8.3 "Turlar": published package tours of travel agencies. */
export default function ToursScreen() {
  const router = useRouter();
  const s = useStyles(makeStyles);
  const state = useAsync(() => tourApi.list().then((r) => r.items), []);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/hotels' as Href));
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title="Turlar" onBack={back} />
      <ScrollView style={s.root} contentContainerStyle={s.content}>
        <Muted>TÜRSAB üyesi seyahat acentelerinin rehberli paket turları.</Muted>
        <AsyncView<TourCard[]> state={state} isEmpty={(d) => d.length === 0} emptyText="Şu anda yayında tur yok.">
          {(items) => items.map((t) => {
            const src = tourPhotoSrc(t.coverUrl);
            return (
              <Tap key={t.id} onPress={() => router.push(`/tur/${t.id}` as Href)} accessibilityRole="button"
                accessibilityLabel={`${t.title}, ${t.departureCity} kalkışlı, ${formatTry(t.priceFrom)}`} style={s.card}>
                {src ? <Image source={{ uri: src }} style={s.cover} contentFit="cover" accessible={false} /> : null}
                <View style={s.body}>
                  <Text style={s.title}>{t.title}</Text>
                  <Muted>{`${t.departureCity} kalkışlı, ${durationText(t.days, t.nights)}`}</Muted>
                  <Text style={s.price}>{`${formatTry(t.priceFrom)} kişi başı başlayan fiyat`}</Text>
                  <Muted>{t.nextDeparture ? `En yakın kalkış ${formatDate(t.nextDeparture)}, ${t.agencyName}` : `Şu anda satışta kalkış yok, ${t.agencyName}`}</Muted>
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

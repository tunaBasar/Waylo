import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { Image } from 'expo-image';
import { API_URL } from '@/config';
import { PhotoFallback } from '@/components/PhotoFallback';
import { PhotoCredit } from '@/components/home/PhotoCredit';
import { discoverHotels, hotelCoverUrl } from '@/features/hotels/api';
import { planWindow } from '@/features/plan/plan';
import type { CityCard } from '@/features/plan/home';
import { money } from '@/features/format';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;

export const POPULAR_CITIES = [
  { value: 'Antalya', title: t('Antalya') }, { value: 'Muğla', title: t('Muğla / Bodrum') },
  { value: 'İzmir', title: t('İzmir') }, { value: 'Nevşehir', title: t('Nevşehir / Kapadokya') },
];
// loaded once per app session
let cache: Promise<CityCard[]> | null = null;
function load(): Promise<CityCard[]> {
  const w = planWindow('NOW');
  return Promise.all(POPULAR_CITIES.map(async (c): Promise<CityCard | null> => {
    try {
      const r = await discoverHotels({ city: c.value, adults: 2, page: 0, size: 1, sort: 'price', from: w.from, days: w.days });
      const h = r.items[0];
      return h ? { ...c, cover: hotelCoverUrl(API_URL, h), credit: h.coverCredit ?? null, price: money(h.fromPrice.amount, h.fromPrice.currency), amount: h.fromPrice.amount, currency: h.fromPrice.currency, total: r.total } : null;
    } catch { return null; }
  })).then((a) => a.filter((x): x is CityCard => x !== null));
}

/** The popular city cards (cheapest bookable hotel per city, its cover and the bookable hotel count). Empty until loaded. */
export function usePopularCities(): CityCard[] {
  const { locale } = useT();
  const [cards, setCards] = useState<CityCard[]>([]);
  useEffect(() => {
    let alive = true;
    cache ??= load().then((c) => { if (c.length === 0) cache = null; return c; });
    cache.then((c) => { if (alive) setCards(c); });
    return () => { alive = false; };
  }, []);
  // the price follows the language ("₺2,050.00" in English), the cache keeps the raw amount
  return cards.map((c) => (c.amount != null && c.currency ? { ...c, price: money(c.amount, c.currency, locale) } : c));
}

/** "Popüler tatil şehirleri": horizontal photo cards with the cheapest nightly price; hidden when nothing loads. */
export function PopularCities({ cards, onPick }: { cards: CityCard[]; onPick: (city: { value: string; title: string }) => void }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  if (cards.length === 0) return null;
  return (
    <View style={{ gap: space.md }}>
      <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Popüler tatil şehirleri')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.strip} contentContainerStyle={s.stripContent}>
        {cards.map((c) => (
          <Pressable key={c.value} accessibilityRole="button" accessibilityLabel={t("{name}, 2 yetişkin için gecelik {price}'den", { name: t(c.title), price: c.price })} onPress={() => onPick(c)} style={s.card}>
            <View>
              {c.cover ? <Image accessibilityLabel="" source={{ uri: c.cover }} contentFit="cover" style={s.photo} accessibilityIgnoresInvertColors /> : <PhotoFallback style={s.photo} />}
              {c.cover ? <PhotoCredit credit={c.credit} /> : null}
            </View>
            <View style={s.body}>
              <Text numberOfLines={1} style={[type.titleMd, { color: color.onSurface }]}>{t(c.title)}</Text>
              <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t("2 yetişkin için gecelik {price}'den", { price: c.price })}</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const makeStyles = ({ radius, card, shadow }: Theme) => StyleSheet.create({
  // Bleeds to the screen edges (parent content has padding space.xl) so the next card peeks in.
  strip: { marginHorizontal: -space.xl },
  stripContent: { paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.md },
  card: { width: 200, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, ...shadow },
  photo: { width: '100%', aspectRatio: 4 / 3 },
  body: { padding: space.md, gap: 2 },
});

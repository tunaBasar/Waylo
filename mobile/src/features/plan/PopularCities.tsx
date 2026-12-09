import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { Image } from 'expo-image';
import { API_URL } from '@/config';
import { PhotoFallback } from '@/components/PhotoFallback';
import { discoverHotels, hotelCoverUrl } from '@/features/hotels/api';
import { planWindow } from '@/features/plan/plan';
import { money } from '@/features/format';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

export const POPULAR_CITIES = [
  { value: 'Antalya', title: 'Antalya' }, { value: 'Muğla', title: 'Muğla / Bodrum' },
  { value: 'İzmir', title: 'İzmir' }, { value: 'Nevşehir', title: 'Nevşehir / Kapadokya' },
];
type Card = { value: string; title: string; cover: string | null; price: string };
// loaded once per app session
let cache: Promise<Card[]> | null = null;
function load(): Promise<Card[]> {
  const w = planWindow('NOW');
  return Promise.all(POPULAR_CITIES.map(async (c) => {
    try {
      const r = await discoverHotels({ city: c.value, adults: 2, page: 0, size: 1, sort: 'price', from: w.from, days: w.days });
      const h = r.items[0];
      return h ? { ...c, cover: hotelCoverUrl(API_URL, h), price: money(h.fromPrice.amount, h.fromPrice.currency) } : null;
    } catch { return null; }
  })).then((a) => a.filter((x): x is Card => x !== null));
}

/** "Popüler tatil şehirleri": photo cards with the cheapest nightly price; hidden when nothing loads. */
export function PopularCities({ onPick }: { onPick: (city: { value: string; title: string }) => void }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const [cards, setCards] = useState<Card[]>([]);
  useEffect(() => {
    let alive = true;
    cache ??= load().then((c) => { if (c.length === 0) cache = null; return c; });
    cache.then((c) => { if (alive) setCards(c); });
    return () => { alive = false; };
  }, []);
  if (cards.length === 0) return null;
  return (
    <View style={{ gap: space.md }}>
      <Text accessibilityRole="header" style={[type.headlineMd, { color: color.onSurface }]}>Popüler tatil şehirleri</Text>
      <View style={s.grid}>
        {cards.map((c) => (
          <Pressable key={c.value} accessibilityRole="button" accessibilityLabel={`${c.title}, gecelik ${c.price}'den`} onPress={() => onPick(c)} style={s.card}>
            {c.cover ? <Image source={{ uri: c.cover }} contentFit="cover" style={s.photo} /> : <PhotoFallback style={s.photo} />}
            <View style={s.body}>
              <Text numberOfLines={1} style={[type.titleMd, { color: color.onSurface }]}>{c.title}</Text>
              <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{`Gecelik ${c.price}'den`}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const makeStyles = ({ radius, card }: Theme) => StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  card: { width: '47.5%', flexGrow: 1, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor },
  photo: { width: '100%', aspectRatio: 4 / 3 },
  body: { padding: space.md, gap: 2 },
});

/**
 * D118 "Bu otelle hazır paketler" on the hotel detail screen: compact cards (title, nights, creator, part icons)
 * opening package/{id}. Renders nothing while loading, on error or when no published package has this hotel.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { Tap } from '@/components/Tap';
import { packageParts, TRANSPORT_MODE_TEXT, type CuratedPackage } from '@/features/packages/curatedPackages';
import { fetchHotelPackages, HOTEL_PACKAGES_TITLE } from '@/features/hotel/hotelPackages';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

type Part = ReturnType<typeof packageParts>[number];
const PART_ICON: Record<Part, React.ComponentProps<typeof MaterialCommunityIcons>['name']> = {
  HOTEL: 'bed-outline', FLIGHT: 'airplane', BUS: 'bus', CAR: 'car-outline',
};
const PART_TEXT: Record<Part, string> = { HOTEL: 'Otel', FLIGHT: TRANSPORT_MODE_TEXT.FLIGHT, BUS: TRANSPORT_MODE_TEXT.BUS, CAR: 'Araç' };

export function HotelPackages({ hotelId, city }: { hotelId: string; city: string | null | undefined }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const router = useRouter();
  const { t } = useT();
  const key = `${hotelId}|${city ?? ''}`;
  const [loaded, setLoaded] = useState<{ key: string; items: CuratedPackage[] } | null>(null);

  useEffect(() => {
    if (!hotelId || !city?.trim()) return;
    let off = false;
    fetchHotelPackages(hotelId, city)
      .then((items) => { if (!off) setLoaded({ key, items }); })
      .catch(() => { /* advisory section: hidden on error */ });
    return () => { off = true; };
  }, [hotelId, city, key]);

  const items = loaded && loaded.key === key ? loaded.items : [];
  if (items.length === 0) return null;

  return (
    <View style={s.wrap}>
      <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t(HOTEL_PACKAGES_TITLE)}</Text>
      {items.map((p) => {
        const nights = t('{count} gece', { count: p.nights });
        const creator = t('Hazırlayan: {name}', { name: p.ownerType === 'WAYLO' ? 'Waylo' : p.creatorName ?? '' });
        return (
        <Tap key={p.id} accessibilityRole="link" accessibilityLabel={`${p.title}, ${nights}`}
          onPress={() => router.push(`/package/${encodeURIComponent(p.id)}` as Href)} style={s.card}>
          <Text style={[type.titleMd, { color: color.onSurface }]}>{p.title}</Text>
          <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${nights} · ${creator}`}</Text>
          <View style={s.parts}>
            {packageParts(p).map((part) => (
              <View key={part} style={s.part}>
                <MaterialCommunityIcons name={PART_ICON[part]} size={16} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
                <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t(PART_TEXT[part])}</Text>
              </View>
            ))}
          </View>
        </Tap>
        );
      })}
    </View>
  );
}

const makeStyles = ({ radius, card }: Theme) => StyleSheet.create({
  wrap: { gap: space.sm },
  card: {
    backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg,
    padding: space.lg, gap: space.xs, minHeight: MIN_TOUCH, overflow: 'hidden',
  },
  parts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.xs },
  part: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});

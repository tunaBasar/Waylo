import { StyleSheet, Text, View } from 'react-native';
import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { PhotoFallback } from '@/components/PhotoFallback';
import { CoverCredit } from '@/components/CoverCredit';
import { API_URL } from '@/config';
import { hotelCoverUrl, hotelsApi } from '@/features/hotels/api';
import { creatorText, packageParts, type CuratedPackage } from '@/features/packages/curatedPackages';
import { CARD_ADULTS, CARD_CALENDAR_DAYS, cheapestStay, istanbulToday, priceLineText } from '@/features/packages/packagePrice';
import { cityNightsText } from '@/features/packages/packagePlan';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const PART_ICON: Record<'HOTEL' | 'FLIGHT' | 'BUS' | 'CAR', { icon: IconName; label: string }> = {
  HOTEL: { icon: 'bed-outline', label: t('otel') },
  FLIGHT: { icon: 'airplane', label: t('uçak') },
  BUS: { icon: 'bus', label: t('otobüs') },
  CAR: { icon: 'car-outline', label: t('araç') },
};

/** Cover URL of a package: the hotel cover snapshot (real, credited photo) or null for the fallback. */
export const packageCoverUrl = (p: CuratedPackage): string | null => hotelCoverUrl(API_URL, { id: p.hotel.id, coverMediaId: p.hotel.coverMediaId });

/** D118 card: hotel cover with credit, title, city · nights, creator line, part icons, stay price line (contract 7). */
export function PackageCard({ pkg, onPress, width }: { pkg: CuratedPackage; onPress: () => void; width?: number }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  const [priceLine, setPriceLine] = useState<string | null>(null);
  const cover = packageCoverUrl(pkg);
  const parts = packageParts(pkg);
  const partsLabel = t('İçerik: {items}', { items: parts.map((x) => t(PART_ICON[x].label)).join(', ') });

  // One hotel calendar call per card: from today, 60 days, 2 adults. No line when it fails or has no complete run.
  const { id: hotelId } = pkg.hotel;
  const { nights, startFrom, startTo } = pkg;
  useEffect(() => {
    let alive = true;
    const today = istanbulToday();
    hotelsApi.calendar(hotelId, { from: today, days: CARD_CALENDAR_DAYS, adults: CARD_ADULTS })
      .then((days) => { if (alive) setPriceLine(priceLineText(cheapestStay(days ?? [], nights, { startFrom, startTo }, today), nights, t, locale)); })
      .catch(() => { if (alive) setPriceLine(null); });
    return () => { alive = false; };
  }, [hotelId, nights, startFrom, startTo, t, locale]);

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${pkg.title}, ${cityNightsText(pkg, t)}, ${creatorText(pkg, t)}, ${partsLabel}${priceLine ? `, ${priceLine}` : ''}`} onPress={onPress} style={[s.card, width ? { width } : null]}>
      {cover ? <Image source={{ uri: cover }} accessibilityLabel={pkg.hotel.name} contentFit="cover" style={s.cover} /> : <PhotoFallback style={s.cover} />}
      {cover ? <CoverCredit credit={pkg.hotel.coverCredit} /> : null}
      <View style={s.body}>
        <Text numberOfLines={2} style={[type.titleMd, { color: color.onSurface }]}>{pkg.title}</Text>
        <Text numberOfLines={1} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{cityNightsText(pkg, t)}</Text>
        <Text numberOfLines={1} style={[type.labelSm, { color: color.onSurfaceVariant }]}>{creatorText(pkg, t)}</Text>
        {priceLine ? <Text numberOfLines={2} style={[type.labelLg, { color: color.onSurface }]} testID="package-price">{priceLine}</Text> : null}
        <View style={s.parts} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {parts.map((x) => <MaterialCommunityIcons key={x} name={PART_ICON[x].icon} size={20} color={color.primary} />)}
        </View>
      </View>
    </Pressable>
  );
}

const makeStyles = ({ radius, card }: Theme) => StyleSheet.create({
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, overflow: 'hidden', minHeight: MIN_TOUCH },
  cover: { width: '100%', aspectRatio: 16 / 9 },
  body: { padding: space.lg, gap: space.xs },
  parts: { flexDirection: 'row', gap: space.sm, paddingTop: space.xs },
});

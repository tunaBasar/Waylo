import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { PhotoFallback } from '@/components/PhotoFallback';
import { CoverCredit } from '@/components/CoverCredit';
import { API_URL } from '@/config';
import { hotelCoverUrl } from '@/features/hotels/api';
import { creatorText, packageParts, type CuratedPackage } from '@/features/packages/curatedPackages';
import { cityNightsText } from '@/features/packages/packagePlan';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const PART_ICON: Record<'HOTEL' | 'FLIGHT' | 'BUS' | 'CAR', { icon: IconName; label: string }> = {
  HOTEL: { icon: 'bed-outline', label: 'otel' },
  FLIGHT: { icon: 'airplane', label: 'uçak' },
  BUS: { icon: 'bus', label: 'otobüs' },
  CAR: { icon: 'car-outline', label: 'araç' },
};

/** Cover URL of a package: the hotel cover snapshot (real, credited photo) or null for the fallback. */
export const packageCoverUrl = (p: CuratedPackage): string | null => hotelCoverUrl(API_URL, { id: p.hotel.id, coverMediaId: p.hotel.coverMediaId });

/** D118 card: hotel cover with credit, title, city · nights, creator line, part icons. No price (contract 7). */
export function PackageCard({ pkg, onPress, width }: { pkg: CuratedPackage; onPress: () => void; width?: number }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const cover = packageCoverUrl(pkg);
  const parts = packageParts(pkg);
  const partsLabel = `İçerik: ${parts.map((x) => PART_ICON[x].label).join(', ')}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${pkg.title}, ${cityNightsText(pkg)}, ${creatorText(pkg)}, ${partsLabel}`} onPress={onPress} style={[s.card, width ? { width } : null]}>
      {cover ? <Image source={{ uri: cover }} accessibilityLabel={pkg.hotel.name} contentFit="cover" style={s.cover} /> : <PhotoFallback style={s.cover} />}
      {cover ? <CoverCredit credit={pkg.hotel.coverCredit} /> : null}
      <View style={s.body}>
        <Text numberOfLines={2} style={[type.titleMd, { color: color.onSurface }]}>{pkg.title}</Text>
        <Text numberOfLines={1} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{cityNightsText(pkg)}</Text>
        <Text numberOfLines={1} style={[type.labelSm, { color: color.onSurfaceVariant }]}>{creatorText(pkg)}</Text>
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

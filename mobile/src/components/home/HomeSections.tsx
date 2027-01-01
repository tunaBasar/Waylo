import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { PhotoCredit } from '@/components/home/PhotoCredit';
import type { Mode } from '@/components/SearchHeader';
import type { CityCard } from '@/features/plan/home';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import type { TFn } from '@/i18n/i18n';
import { tNode } from '@/i18n/node';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const products = (t: TFn): { key: Mode; label: string; icon: IconName }[] => [
  { key: 'plan', label: t('Tatil'), icon: 'white-balance-sunny' },
  { key: 'flights', label: t('Uçak'), icon: 'airplane' },
  { key: 'hotels', label: t('Otel'), icon: 'bed-outline' },
  { key: 'bus', label: t('Otobüs'), icon: 'bus' },
  { key: 'cars', label: t('Araç'), icon: 'car-outline' },
];

/** D103 five round product buttons (they replace the D101 product tab card and open the same forms). */
export function ProductButtons({ onPick }: { onPick: (m: Mode) => void }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  return (
    <View style={s.row}>
      {products(t).map((p) => (
        <Pressable key={p.key} accessibilityRole="button" accessibilityLabel={p.label} onPress={() => onPick(p.key)} scale style={s.product}>
          <View style={s.circle}>
            <MaterialCommunityIcons name={p.icon} size={26} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
          </View>
          <Text numberOfLines={1} style={[type.labelLg, { color: color.onSurface }]}>{p.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** "Öne çıkan": the city with the most bookable hotels, its cheapest nightly price on a photo with a dark scrim. */
export function FeaturedCity({ city, onPress }: { city: CityCard; onPress: () => void }) {
  const { type, color } = useTheme();
  const { t } = useT();
  const s = useStyles(makeStyles);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t("Öne çıkan: {title}, 2 yetişkin için gecelik {price}'den. Tatil planla.", { title: t(city.title), price: city.price })} onPress={onPress} scale style={s.featured}>
      {city.cover ? <Image accessibilityLabel="" source={{ uri: city.cover }} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors accessible={false} /> : null}
      <View pointerEvents="none" style={[s.featuredScrim, { backgroundColor: color.photoScrim }]} />
      <PhotoCredit credit={city.cover ? city.credit : null} style={s.featuredCredit} />
      <View style={s.featuredBody}>
        <View style={s.tag}><Text style={s.tagText}>{t('Öne çıkan')}</Text></View>
        <Text numberOfLines={1} style={[type.headlineLg, s.onPhoto]}>{t(city.title)}</Text>
        <Text numberOfLines={1} style={[type.bodyLg, s.onPhoto]}>
          {tNode(t, "2 yetişkin için gecelik {price}'den", 'price', <Text style={{ fontFamily: type.titleMd.fontFamily }}>{city.price}</Text>)}
        </Text>
      </View>
    </Pressable>
  );
}

const makeStyles = ({ color, type, radius, shadow }: Theme) => StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  product: { flex: 1, minHeight: MIN_TOUCH, alignItems: 'center', gap: space.sm, paddingVertical: space.xs, borderRadius: radius.md },
  circle: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: color.primaryContainer },
  featured: { height: 180, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.primaryContainer, justifyContent: 'flex-end', ...shadow },
  featuredScrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '65%' },
  featuredBody: { padding: space.lg, gap: space.xs },
  featuredCredit: { left: undefined, right: space.sm, top: space.sm, bottom: undefined },
  tag: { alignSelf: 'flex-start', backgroundColor: color.primary, borderRadius: radius.full, paddingHorizontal: space.md, paddingVertical: space.xs },
  tagText: { ...type.labelLg, color: color.onPrimary },
  onPhoto: { color: '#FFFFFF' },
});

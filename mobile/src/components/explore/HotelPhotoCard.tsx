import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { PhotoFallback } from '@/components/PhotoFallback';
import { CoverCredit } from '@/components/CoverCredit';
import { HeartButton } from '@/features/favourites/HeartButton';
import type { RatingChip } from '@/features/hotel/detail';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

export type HotelPhotoCardProps = {
  hotelId: string;
  /** Cover URL (already resolved with hotelCoverUrl) or null for the photo fallback. */
  cover: string | null;
  coverCredit?: string | null;
  name: string;
  /** Town line under the name. */
  place: string;
  /** Hotel star rating, clamped to 0..5 here. */
  starRating: number;
  /** D103 5-point rating chip on the photo ("4,6 Harika · 642 yorum"); only when reviews exist. */
  rating?: RatingChip | null;
  /** topic 4: the hotel has no reviews yet (reviewCount 0, not unknown) */
  noReviews?: boolean;
  /** Legacy score chip next to the stars (planner results keep it, look unchanged). */
  scoreText?: string | null;
  /** Main price line, e.g. "Gecelik ₺1.550,00'den başlayan". */
  price?: string | null;
  /** Small line under the price. */
  detail?: string | null;
  /** Mono font for the detail line (planner look). */
  detailMono?: boolean;
  accessibilityLabel: string;
  onPress: () => void;
  /** Return path of the heart's login gate. */
  returnTo: string;
};

export function clampStars(n: number): number {
  return Math.max(0, Math.min(5, Math.round(n)));
}

/**
 * Full photo hotel card of the D103 planner results (PHOTO-LED-DESIGN-CONTRACT 7): photo with credit, heart on the
 * photo, stars, name, town, price. Shared by the planner, Keşfet and Favoriler.
 */
export function HotelPhotoCard(p: HotelPhotoCardProps) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const stars = clampStars(p.starRating);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={p.accessibilityLabel} onPress={p.onPress} style={s.result}>
        <View>
          {p.cover ? <Image source={{ uri: p.cover }} accessibilityLabel={p.name} contentFit="cover" style={s.cover} /> : <PhotoFallback style={s.cover} />}
          {p.rating ? (
            <View accessible accessibilityLabel={p.rating.label} style={s.ratingChip}>
              <Text style={[type.labelLg, { color: color.onPhoto }]}>
                {p.rating.score}{p.rating.word ? ` ${p.rating.word}` : ''}
                <Text style={[type.labelSm, { color: color.onPhoto }]}>{` · ${p.rating.count}`}</Text>
              </Text>
            </View>
          ) : p.noReviews ? (
            <View style={s.ratingChip} testID="no-reviews">
              <Text style={[type.labelSm, { color: color.onPhoto }]}>{t('Henüz değerlendirme yok')}</Text>
            </View>
          ) : null}
        </View>
        {p.cover ? <CoverCredit credit={p.coverCredit ?? null} /> : null}
        <View style={s.resultBody}>
          <View style={s.metaRow}>
            <View accessible accessibilityLabel={t('{count} yıldız', { count: stars })} style={s.starBox}>
              <MaterialCommunityIcons name="star" size={16} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
              <Text style={[type.labelLg, { color: color.primary }]}>{t('{count} yıldız', { count: stars })}</Text>
            </View>
            {p.scoreText ? <View style={s.chip}><Text style={[type.monoSm, { color: color.onSurface }]}>{p.scoreText}</Text></View> : null}
          </View>
          <Text numberOfLines={2} style={[type.headlineMd, { color: color.onSurface }]}>{p.name}</Text>
          <Text numberOfLines={1} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{p.place}</Text>
          {p.price ? <Text style={[type.titleMd, { color: color.onSurface }]}>{p.price}</Text> : null}
          {p.detail ? <Text style={[p.detailMono ? type.monoSm : type.labelSm, { color: color.onSurfaceVariant }]}>{p.detail}</Text> : null}
        </View>
      </Pressable>
      <HeartButton hotelId={p.hotelId} returnTo={p.returnTo} floating hotelName={p.name} />
    </View>
  );
}

/** Placeholder with the card's shape, shown only while a request runs. */
export function HotelPhotoCardSkeleton() {
  const s = useStyles(makeStyles);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={s.result}>
      <View style={[s.cover, s.skel]} />
      <View style={s.resultBody}>
        <View style={[s.line, { width: '30%' }]} />
        <View style={[s.line, { width: '75%', height: 18 }]} />
        <View style={[s.line, { width: '40%' }]} />
        <View style={[s.line, { width: '55%' }]} />
      </View>
    </View>
  );
}

const makeStyles = ({ color, radius, card }: Theme) => StyleSheet.create({
  result: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, overflow: 'hidden', minHeight: MIN_TOUCH },
  cover: { width: '100%', aspectRatio: 16 / 9, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  resultBody: { padding: space.lg, gap: space.xs },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  starBox: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  chip: { backgroundColor: color.surfaceContainer, borderRadius: radius.full, paddingHorizontal: space.sm, paddingVertical: space.xs },
  ratingChip: { position: 'absolute', left: space.md, bottom: space.md, backgroundColor: color.photoScrim, borderRadius: radius.full, paddingHorizontal: space.md, paddingVertical: space.xs },
  skel: { backgroundColor: color.surfaceContainer },
  line: { height: 12, borderRadius: radius.sm, backgroundColor: color.surfaceContainer },
});

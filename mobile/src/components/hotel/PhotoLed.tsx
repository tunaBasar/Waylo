import { useState, type ReactNode } from 'react';
import { useModalInert } from '@/components/useModalInert';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '@/components/Tap';
import { Button } from '@/components/ui';
import { PhotoFallback } from '@/components/PhotoFallback';
import { API_URL } from '@/config';
import { creditLine, photoUrl, type HotelPhoto } from '@/features/hotels/api';
import { HotelGallery } from '@/features/hotels/HotelGallery';
import { money } from '@/features/format';
import { photoStrip, type FactTile, type RatingChip } from '@/features/hotel/detail';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { ApproxForeign } from '@/i18n/ForeignPrice';

/** Text on photos uses the theme's onPhoto on scrim.strong (AA for white text on any photo, PHOTO-LED-DESIGN-CONTRACT 1.3). */

const HERO_HEIGHT = 380;

/** Round 44 pt button holder on the photo (surface circle so the icon is readable on any photo). */
export function HeroCircle({ children }: { children: ReactNode }) {
  const s = useStyles(makeStyles);
  return <View style={s.circle}>{children}</View>;
}

/** Full-bleed hero photo with a top action row, name, town, rating chip and the photo credit on a scrim. */
export function HotelHero({ hotelId, photo, name, town, rating, onBack, actions, onShowMap }: {
  hotelId: string; photo: HotelPhoto | null; name: string; town: string; rating: RatingChip | null;
  onBack: () => void; actions?: ReactNode;
  /** Trailing "Haritada göster" on the town line (HOTEL-MAP-CONTRACT 3), only for a pinnable hotel. */
  onShowMap?: () => void;
}) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const [failed, setFailed] = useState(false);
  const credit = creditLine(photo?.credit, t);
  return (
    <View style={[s.hero, { height: HERO_HEIGHT + insets.top }]}>
      {photo && !failed ? (
        <Image source={{ uri: photoUrl(API_URL, hotelId, photo.id) }} accessibilityLabel={photo.caption ?? undefined} contentFit="cover"
          onError={() => setFailed(true)} style={StyleSheet.absoluteFill} />
      ) : <PhotoFallback style={StyleSheet.absoluteFill} />}
      <View style={[s.topBand, { paddingTop: insets.top + space.sm }]}>
        <HeroCircle>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Geri')} onPress={onBack} style={s.iconBtn}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
          </Pressable>
        </HeroCircle>
        <View style={s.actions}>{actions}</View>
      </View>
      <View style={s.scrim}>
        <Text accessibilityRole="header" numberOfLines={2} style={[type.headlineLg, { color: color.onPhoto }]}>{name}</Text>
        <View style={s.townRow}>
          <MaterialCommunityIcons name="map-marker-outline" size={18} color={color.onPhoto} accessibilityElementsHidden importantForAccessibility="no" />
          <Text numberOfLines={1} style={[type.bodyLg, { color: color.onPhoto, flex: 1 }]}>{town}</Text>
          {onShowMap ? (
            <Pressable accessibilityRole="link" accessibilityLabel={t('Haritada göster')} onPress={onShowMap} style={s.mapLink} testID="show-on-map">
              <Text style={[type.labelLg, { color: color.onPhoto, textDecorationLine: 'underline' }]}>{t('Haritada göster')}</Text>
            </Pressable>
          ) : null}
        </View>
        {rating ? (
          <View accessible accessibilityLabel={rating.label} style={s.chip} testID="rating-chip">
            <MaterialCommunityIcons name="star" size={16} color={color.warning} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={[type.labelLg, { color: color.onSurface }]}>
              {rating.score}
              <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${rating.word ? ` ${rating.word}` : ''} · ${rating.count}`}</Text>
            </Text>
          </View>
        ) : null}
        {credit ? <Text numberOfLines={1} style={[type.labelSm, { color: color.onPhoto }]} testID="hero-credit">{credit}</Text> : null}
      </View>
    </View>
  );
}

/** Up to three fact tiles; renders nothing without facts. */
export function FactTiles({ tiles }: { tiles: FactTile[] }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  if (tiles.length === 0) return null;
  return (
    <View style={s.tiles} testID="fact-tiles">
      {tiles.map((t) => (
        <View key={t.key} accessible accessibilityLabel={t.detail ? `${t.title}, ${t.detail}` : t.title} style={s.tile}>
          <MaterialCommunityIcons name={t.icon as never} size={26} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
          <Text numberOfLines={2} style={[type.labelLg, { color: color.onSurface, textAlign: 'center' }]}>{t.title}</Text>
          {t.detail ? <Text numberOfLines={2} style={[type.labelSm, { color: color.onSurfaceVariant, textAlign: 'center' }]}>{t.detail}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** Photos after the hero (max three); the last one carries "+N". Any tile opens the full gallery. */
export function PhotoStrip({ hotelId, photos }: { hotelId: string; photos: HotelPhoto[] }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  useModalInert(open);
  const { shown, more } = photoStrip(photos);
  if (shown.length === 0) return null;
  return (
    <>
      <View style={s.strip} testID="photo-strip">
        {shown.map((p, i) => {
          const last = i === shown.length - 1 && more > 0;
          return (
            <Pressable key={p.id} accessibilityRole="button" onPress={() => setOpen(true)}
              accessibilityLabel={last ? t('Tüm fotoğraflar, {count} fotoğraf', { count: photos.length }) : p.caption ? t('Fotoğrafları aç, {caption}', { caption: p.caption }) : t('Fotoğrafları aç')} style={s.stripItem}>
              <Image accessibilityLabel="" source={{ uri: photoUrl(API_URL, hotelId, p.id) }} contentFit="cover" style={StyleSheet.absoluteFill} />
              {last ? (
                <View style={s.more}><Text style={[type.headlineMd, { color: color.onPhoto }]}>{`+${more}`}</Text></View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={[s.modal, { paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.md }]}>
          <View style={s.modalBar}>
            <Text accessibilityRole="header" style={[type.titleMd, s.modalTitle]}>{t('Fotoğraflar ({count})', { count: photos.length })}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={() => setOpen(false)} style={s.iconBtn}>
              <MaterialCommunityIcons name="close" size={26} color={s.modalTitle.color} accessibilityElementsHidden importantForAccessibility="no" />
            </Pressable>
          </View>
          <HotelGallery hotelId={hotelId} photos={photos} />
        </View>
      </Modal>
    </>
  );
}

/** Sticky bottom bar: "Gecelik ₺X'den" (only with a real price) and the "Tarih seçin" action. */
export function StickyPriceBar({ nightly, action, onPress }: {
  nightly: { amount: number; currency: string } | null; action?: string; onPress: () => void;
}) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { t, locale } = useT();
  const price = nightly ? (locale === 'tr-TR' ? money(nightly.amount, nightly.currency)
    : new Intl.NumberFormat(locale, { style: 'currency', currency: nightly.currency, currencyDisplay: 'narrowSymbol' }).format(nightly.amount)) : '';
  return (
    <View style={[s.bar, { paddingBottom: space.sm + insets.bottom }]} testID="hotel-price-bar">
      {nightly ? (
        <View accessible accessibilityLabel={t("Gecelik {price}'den", { price })} style={{ flexShrink: 1 }}>
          <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Gecelik')}</Text>
          <Text numberOfLines={1} style={[type.headlineMd, { color: color.onSurface }]}>{t("{price}'den", { price })}</Text>
          {nightly.currency === 'TRY' ? <ApproxForeign amount={nightly.amount} /> : null}
        </View>
      ) : null}
      <View style={{ flex: 1 }}><Button title={action ?? t('Tarih seçin')} onPress={onPress} /></View>
    </View>
  );
}

const makeStyles = ({ color, radius, card, name, scrim, shadow }: Theme) => StyleSheet.create({
  hero: { width: '100%', backgroundColor: color.surfaceContainer, justifyContent: 'space-between' },
  topBand: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.lg, paddingBottom: space.sm, backgroundColor: scrim.soft },
  actions: { flexDirection: 'row', gap: space.sm },
  circle: { width: MIN_TOUCH + 4, height: MIN_TOUCH + 4, borderRadius: radius.full, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', ...shadow },
  iconBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
  scrim: { backgroundColor: scrim.strong, paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: space.xxxl + space.lg, gap: space.sm },
  townRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  mapLink: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.xs, borderRadius: radius.sm },
  chip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.xs, backgroundColor: color.surface, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.xs },
  tiles: { flexDirection: 'row', gap: space.md },
  tile: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xs, minHeight: 96, padding: space.md, borderRadius: radius.xl,
    backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, ...shadow,
  },
  strip: { flexDirection: 'row', gap: space.md },
  stripItem: { flex: 1, aspectRatio: 1.45, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: color.surfaceContainer },
  more: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: scrim.strong, alignItems: 'center', justifyContent: 'center' },
  modal: { flex: 1, backgroundColor: color.surface, paddingHorizontal: space.lg, gap: space.md },
  modalBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { color: color.onSurface },
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.xl, paddingTop: space.md,
    backgroundColor: name === 'light' ? color.surfaceLowest : color.surfaceContainer,
    borderTopWidth: name === 'light' ? 1 : 0, borderTopColor: color.outlineVariant,
  },
});

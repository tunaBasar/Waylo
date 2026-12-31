import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { Button } from '@/components/ui';
import { PhotoFallback } from '@/components/PhotoFallback';
import { CoverCredit } from '@/components/CoverCredit';
import { mapThemeProps } from '@/components/map/mapStyle';
import { FIT_PADDING, boundsRegion, fromPinText, nightlyLine, pinBounds, pinLabel, pinText, type LatLon, type Nightly } from '@/features/hotel/map';
import type { RatingChip } from '@/features/hotel/detail';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

export type MapHotel = {
  id: string;
  name: string;
  /** Town line of the card. */
  place: string;
  cover: string | null;
  coverCredit?: string | null;
  rating: RatingChip | null;
  /** Nightly price of a dated search; null gives a plain pin. */
  nightly: Nightly | null;
  /** From-price of an undated item; the pin reads "X TL'den". */
  fromPrice?: Nightly | null;
  point: LatLon;
};

/**
 * Harita view of the Keşfet results (HOTEL-MAP-CONTRACT 4): fills the results area, price pins, fit to all pins,
 * tapping a pin shows a bottom card, tapping the map or the card's close button hides it, a floating "Liste" goes back.
 */
export function ResultsMap({ hotels, onOpen, onList }: { hotels: MapHotel[]; onOpen: (id: string) => void; onList: () => void }) {
  const theme = useTheme();
  const { t, locale } = useT();
  const { color, type } = theme;
  const s = useStyles(makeStyles);
  const ref = useRef<MapView>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const points = useMemo(() => hotels.map((h) => h.point), [hotels]);
  const bounds = pinBounds(points);
  const sel = hotels.find((h) => h.id === selected) ?? null;

  const fit = () => {
    if (points.length > 1) {
      ref.current?.fitToCoordinates(points, { edgePadding: { top: FIT_PADDING, right: FIT_PADDING, bottom: FIT_PADDING, left: FIT_PADDING }, animated: false });
    }
  };
  // A new result set (filters) refits; a selection whose hotel left the set shows no card (sel is null).
  useEffect(() => {
    fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotels]);

  return (
    <View style={s.root} testID="results-map">
      {bounds ? (
        <MapView ref={ref} style={StyleSheet.absoluteFill} initialRegion={boundsRegion(bounds)} onMapReady={fit}
          toolbarEnabled={false} showsPointsOfInterests={false}
          onPress={(e) => { if ((e.nativeEvent as { action?: string }).action !== 'marker-press') setSelected(null); }}
          {...mapThemeProps(theme)}>
          {hotels.map((h) => {
            const on = h.id === selected;
            return <PricePin key={`${h.id}-${on ? 1 : 0}`} hotel={h} on={on} onPress={() => setSelected(h.id)} />;
          })}
        </MapView>
      ) : null}

      <View style={s.listFab} pointerEvents="box-none">
        <Pressable accessibilityRole="button" accessibilityLabel={t('Liste')} onPress={onList} tone="surface" style={s.fab} testID="map-back-to-list">
          <MaterialCommunityIcons name="format-list-bulleted" size={18} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={[type.labelLg, { color: color.onSurface }]}>{t('Liste')}</Text>
        </Pressable>
      </View>

      {sel ? (
        <View style={s.card} testID="map-card">
          <View style={s.cardRow}>
            <View style={s.thumbBox}>
              {sel.cover ? <Image source={{ uri: sel.cover }} accessibilityLabel={sel.name} contentFit="cover" style={s.thumb} /> : <PhotoFallback style={s.thumb} />}
            </View>
            <View style={s.cardBody}>
              <Text numberOfLines={2} style={[type.titleMd, { color: color.onSurface }]}>{sel.name}</Text>
              {sel.rating ? (
                <View accessible accessibilityLabel={sel.rating.label} style={s.chip}>
                  <MaterialCommunityIcons name="star" size={14} color={color.warning} accessibilityElementsHidden importantForAccessibility="no" />
                  <Text style={[type.labelSm, { color: color.onSurface }]}>{`${sel.rating.score}${sel.rating.word ? ` ${sel.rating.word}` : ''} · ${sel.rating.count}`}</Text>
                </View>
              ) : null}
              <Text numberOfLines={1} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{sel.place}</Text>
              {sel.nightly ? <Text style={[type.titleMd, { color: color.onSurface }]}>{nightlyLine(sel.nightly, 1, locale, t)}</Text> : null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={() => setSelected(null)} style={s.close} testID="map-card-close">
              <MaterialCommunityIcons name="close" size={22} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
            </Pressable>
          </View>
          {sel.cover ? <CoverCredit credit={sel.coverCredit ?? null} padded={false} /> : null}
          <Button title={t('Oteli görün')} onPress={() => onOpen(sel.id)} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * One price pin. Android draws a custom marker once as a bitmap: drawn before its text is laid out, the pill stays empty
 * (seen on the emulator 14.12). So the pin tracks view changes until its content has been laid out, then stops (map
 * performance). Selecting remounts the pin (key), which draws it again in the selected colours.
 */
function PricePin({ hotel, on, onPress }: { hotel: MapHotel; on: boolean; onPress: () => void }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const [tracks, setTracks] = useState(true);
  const { t, locale } = useT();
  const text = pinText(hotel.nightly, locale) ?? fromPinText(hotel.fromPrice, locale, t);
  const settle = () => { setTimeout(() => setTracks(false), 600); };
  return (
    <Marker identifier={hotel.id} coordinate={hotel.point} tracksViewChanges={tracks} zIndex={on ? 2 : 1}
      accessibilityLabel={pinLabel(hotel.name, hotel.nightly, locale, t)} onPress={onPress} testID={`map-pin-${hotel.id}`}>
      <View style={s.hit} onLayout={tracks ? settle : undefined}>
        {text ? (
          <View style={[s.pill, on && s.pillOn]}>
            <Text style={[type.labelLg, { color: on ? color.onPrimary : color.onSurface }]}>{text}</Text>
          </View>
        ) : (
          <View style={[s.dot, on && s.pillOn]}>
            <MaterialCommunityIcons name="bed-outline" size={16} color={on ? color.onPrimary : color.primary} accessibilityElementsHidden importantForAccessibility="no" />
          </View>
        )}
      </View>
    </Marker>
  );
}

const makeStyles = ({ color, radius, card, shadow }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surfaceContainer },
  hit: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  pill: {
    backgroundColor: color.surface, borderColor: color.primary, borderWidth: 1.5, borderRadius: radius.full,
    paddingHorizontal: space.sm + 2, paddingVertical: space.xs,
  },
  pillOn: { backgroundColor: color.primary, borderColor: color.primary },
  dot: {
    width: 32, height: 32, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center',
    backgroundColor: color.surface, borderColor: color.primary, borderWidth: 1.5,
  },
  listFab: { position: 'absolute', top: space.md, left: 0, right: 0, alignItems: 'center' },
  fab: {
    minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.lg,
    backgroundColor: color.surface, borderRadius: radius.full, ...shadow,
  },
  card: {
    position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: space.sm, padding: space.md,
    backgroundColor: card.backgroundColor, borderRadius: radius.lg, borderWidth: card.borderWidth, borderColor: card.borderColor, ...shadow,
  },
  cardRow: { flexDirection: 'row', gap: space.md },
  thumbBox: { width: 96, height: 96, borderRadius: radius.md, overflow: 'hidden' },
  thumb: { width: 96, height: 96 },
  cardBody: { flex: 1, gap: 2 },
  chip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.xs, backgroundColor: color.surfaceContainer, borderRadius: radius.full, paddingHorizontal: space.sm, paddingVertical: 2 },
  close: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, marginTop: -space.sm, marginRight: -space.sm },
});

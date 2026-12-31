import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import MapView, { Marker } from 'react-native-maps';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { Button } from '@/components/ui';
import { googleMapsLink, mapsLink, previewLabel, zoomRegion, type LatLon } from '@/features/hotel/map';
import { mapThemeProps } from '@/components/map/mapStyle';
import { inAppMapsAvailable } from '@/components/map/mapsAvailable';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** Opens the phone's maps app at the hotel; Google Maps in the browser when that fails (HOTEL-MAP-CONTRACT 2). */
export async function openInMaps(point: LatLon, name: string): Promise<void> {
  const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
  try {
    await Linking.openURL(mapsLink(platform, point, name));
  } catch {
    await Linking.openURL(googleMapsLink(point)).catch(() => undefined);
  }
}

/**
 * "Konum" section of the hotel page (HOTEL-MAP-CONTRACT 3): a still map preview with one teal pin, 16:9 full width,
 * then the address and "Haritada açın". The preview is one button that does the same as the button.
 */
export function HotelLocation({ point, name, address, city }: { point: LatLon; name: string; address: string; city: string }) {
  const theme = useTheme();
  const { color, type } = theme;
  const s = useStyles(makeStyles);
  const { t } = useT();
  const open = () => openInMaps(point, name);
  const town = [address, city].filter(Boolean).join(' · ');
  return (
    <View style={s.section} testID="hotel-location">
      <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Konum')}</Text>
      {inAppMapsAvailable() ? (
      <Pressable accessibilityRole="button" accessibilityLabel={previewLabel(address, city, t)} onPress={open} style={s.preview}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <MapView style={StyleSheet.absoluteFill} initialRegion={zoomRegion(point)} liteMode
            scrollEnabled={false} zoomEnabled={false} rotateEnabled={false} pitchEnabled={false} toolbarEnabled={false}
            {...mapThemeProps(theme)}>
            <Marker coordinate={point} pinColor={color.primary} />
          </MapView>
        </View>
      </Pressable>
      ) : null}
      <View style={s.addressRow}>
        <MaterialCommunityIcons name="map-marker-outline" size={18} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
        <Text style={[type.bodyMd, { color: color.onSurfaceVariant, flex: 1 }]}>{town}</Text>
      </View>
      <Button title={t('Haritada açın')} kind="secondary" onPress={open} />
    </View>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  section: { gap: space.md },
  preview: { width: '100%', aspectRatio: 16 / 9, minHeight: MIN_TOUCH, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.surfaceContainer },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});

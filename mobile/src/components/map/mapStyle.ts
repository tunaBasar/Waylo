import type { MapStyleElement } from 'react-native-maps';
import type { Theme } from '@/theme/theme';

/**
 * Small dark Google Maps style for Android (HOTEL-MAP-CONTRACT 5), close to the dark theme surfaces. iOS uses
 * `userInterfaceStyle` instead. Map styles take literal colours, so these are the only hex values of the map code.
 */
export const DARK_MAP_STYLE: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: '#161D26' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#B6C2D1' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0F141B' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2B3748' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#94A3B8' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0B0F15' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
];

/** Map props that follow the theme: dark style on Android, interface style on iOS. */
export function mapThemeProps(theme: Pick<Theme, 'name'>) {
  const dark = theme.name === 'dark';
  return { userInterfaceStyle: dark ? 'dark' as const : 'light' as const, customMapStyle: dark ? DARK_MAP_STYLE : [] };
}

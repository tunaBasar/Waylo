import { Platform, type TextStyle } from 'react-native';

export type Scheme = 'light' | 'dark';
export type ThemePreference = 'system' | 'light' | 'dark';

export type ThemeColor = {
  primary: string; onPrimary: string; primaryContainer: string; onPrimaryContainer: string;
  secondary: string; onSecondary: string; secondaryContainer: string; onSecondaryContainer: string;
  tertiary: string; onTertiary: string; tertiaryContainer: string; onTertiaryContainer: string;
  success: string; onSuccess: string; successContainer: string; onSuccessContainer: string;
  warning: string; onWarning: string; warningContainer: string; onWarningContainer: string;
  error: string; onError: string; errorContainer: string; onErrorContainer: string;
  background: string; surface: string; surfaceLowest: string; surfaceLow: string; surfaceContainer: string; surfaceHigh: string;
  onSurface: string; onSurfaceVariant: string; outline: string; outlineVariant: string;
  backdrop: string;
  /** D103 text on photos: dark overlay under the text and the text colour on it (AA). */
  photoScrim: string; onPhoto: string;
  seatEmptyBg: string; seatEmptyBorder: string; seatSelectedBg: string; seatSelectedFg: string;
  seatFemaleBg: string; seatFemaleFg: string; seatMaleBg: string; seatMaleFg: string;
};

export type ThemeFont = { display: string; body: string; bodyBold: string; label: string; mono: string; monoSemi: string };
export type TypeKey = 'displayLgMobile' | 'headlineLg' | 'headlineMd' | 'titleMd' | 'bodyLg' | 'bodyMd' | 'labelLg' | 'labelSm' | 'monoMd' | 'monoSm';
export type ThemeRadius = { sm: number; md: number; lg: number; xl: number; full: number };

export type Theme = {
  name: Scheme;
  color: ThemeColor;
  font: ThemeFont;
  type: Record<TypeKey, TextStyle>;
  radius: ThemeRadius;
  /** Card surface: light = surfaceLowest + hairline, dark = surfaceLow tonal, no border. */
  card: { backgroundColor: string; borderWidth: number; borderColor: string };
  /** D103 soft card shadow (0 8 24 rgba(0,0,0,.08)); spread it on photo cards and floating fields. */
  shadow: { shadowColor: string; shadowOffset: { width: number; height: number }; shadowOpacity: number; shadowRadius: number; elevation: number };
  /** Dark scrim colours for text on photos (AA contrast for white text). */
  scrim: { strong: string; soft: string };
  /** Dark floats the bottom bar, light docks it. */
  floatingBottomBar: boolean;
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;
export const MIN_TOUCH = 44;
export const PAGE_MARGIN = 20;

// Android drops the last glyphs of Text with letterSpacing (RN measurement bug: "Aram", "Sepe"), so it is 0 there.
const t = (fontFamily: string, fontSize: number, lineHeight: number, letterSpacing = 0, extra?: TextStyle): TextStyle =>
  ({ fontFamily, fontSize, lineHeight, letterSpacing: Platform.OS === 'android' ? 0 : letterSpacing, ...extra });
const tab: TextStyle = { fontVariant: ['tabular-nums'] };

// D103 (PHOTO-LED-DESIGN-CONTRACT 1.1): teal primary, white text 5.5:1 on #0F766E.
const lightColor: ThemeColor = {
  primary: '#0F766E', onPrimary: '#FFFFFF', primaryContainer: '#CCFBF1', onPrimaryContainer: '#134E4A',
  secondary: '#466275', onSecondary: '#FFFFFF', secondaryContainer: '#C7E3FA', onSecondaryContainer: '#173345',
  tertiary: '#115E59', onTertiary: '#FFFFFF', tertiaryContainer: '#F0FDFA', onTertiaryContainer: '#134E4A',
  success: '#1B6B44', onSuccess: '#FFFFFF', successContainer: '#DCF5E7', onSuccessContainer: '#0E3F27',
  warning: '#8C5100', onWarning: '#FFFFFF', warningContainer: '#FFF0D6', onWarningContainer: '#4D2B00',
  error: '#BA1A1A', onError: '#FFFFFF', errorContainer: '#FFDAD6', onErrorContainer: '#690005',
  background: '#F4F5F7', surface: '#F4F5F7', surfaceLowest: '#FFFFFF', surfaceLow: '#FFFFFF',
  surfaceContainer: '#ECEEF1', surfaceHigh: '#E1E4E8',
  onSurface: '#1B1F24', onSurfaceVariant: '#5B6470', outline: '#7B8490', outlineVariant: '#E1E4E8',
  // photoScrim: AA for white text even over a white photo (same strength as scrim.strong); scrim.soft is decorative only.
  backdrop: '#ECEEF1', photoScrim: 'rgba(4,20,24,0.72)', onPhoto: '#FFFFFF',
  seatEmptyBg: '#FFFFFF', seatEmptyBorder: '#D5D9DE', seatSelectedBg: '#0F766E', seatSelectedFg: '#FFFFFF',
  seatFemaleBg: '#D8F6FF', seatFemaleFg: '#003640', seatMaleBg: '#C7E3FA', seatMaleFg: '#173345',
};

const darkColor: ThemeColor = {
  primary: '#2DD4BF', onPrimary: '#042F2E', primaryContainer: '#134E4A', onPrimaryContainer: '#CCFBF1',
  secondary: '#7BD0FF', onSecondary: '#00354A', secondaryContainer: '#004C69', onSecondaryContainer: '#E3F3FF',
  tertiary: '#5EEAD4', onTertiary: '#042F2E', tertiaryContainer: '#115E59', onTertiaryContainer: '#F0FDFA',
  success: '#4ADE80', onSuccess: '#052E16', successContainer: '#14532D', onSuccessContainer: '#DCFCE7',
  warning: '#FBBF24', onWarning: '#1A120B', warningContainer: '#451A03', onWarningContainer: '#FEF3C7',
  error: '#FCA5A5', onError: '#450A0A', errorContainer: '#7F1D1D', onErrorContainer: '#FEE2E2',
  background: '#0F141B', surface: '#0F141B', surfaceLowest: '#0B0F15', surfaceLow: '#161D26',
  surfaceContainer: '#1C2531', surfaceHigh: '#253040',
  onSurface: '#F1F5F9', onSurfaceVariant: '#B6C2D1', outline: '#64748B', outlineVariant: '#2B3748',
  backdrop: '#0B0F15', photoScrim: 'rgba(4,10,16,0.78)', onPhoto: '#FFFFFF',
  seatEmptyBg: '#161D26', seatEmptyBorder: '#2B3748', seatSelectedBg: '#2DD4BF', seatSelectedFg: '#042F2E',
  seatFemaleBg: '#6E3900', seatFemaleFg: '#FFEDE3', seatMaleBg: '#004C69', seatMaleFg: '#E3F3FF',
};

// Fira Sans: its word space (0.24-0.27em) stays readable at 13-14 px, Plus Jakarta Sans glued "Ne zaman".
const fira: ThemeFont = {
  display: 'FiraSans_800ExtraBold', body: 'FiraSans_400Regular', bodyBold: 'FiraSans_700Bold',
  label: 'FiraSans_600SemiBold', mono: 'FiraSans_700Bold', monoSemi: 'FiraSans_600SemiBold',
};
const lightFont = fira;
const darkFont = fira;

export const lightTheme: Theme = {
  name: 'light',
  color: lightColor,
  font: lightFont,
  type: {
    displayLgMobile: t(lightFont.display, 28, 34, -0.25),
    headlineLg: t(lightFont.bodyBold, 24, 30),
    headlineMd: t(lightFont.bodyBold, 20, 26),
    titleMd: t(lightFont.bodyBold, 16, 22),
    bodyLg: t(lightFont.body, 16, 24),
    bodyMd: t(lightFont.body, 14, 20),
    labelLg: t(lightFont.label, 14, 20),
    labelSm: t(lightFont.label, 13, 18),
    // "mono" keys keep their names for callers but use the text face with tabular digits (code font read as code).
    monoMd: t(lightFont.bodyBold, 14, 20, 0, tab),
    monoSm: t(lightFont.body, 13, 18, 0, tab),
  },
  radius: { sm: 8, md: 12, lg: 20, xl: 24, full: 9999 },
  card: { backgroundColor: lightColor.surfaceLowest, borderWidth: 1, borderColor: lightColor.outlineVariant },
  shadow: { shadowColor: '#000000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.08, shadowRadius: 24, elevation: 4 },
  scrim: { strong: 'rgba(4,20,24,0.72)', soft: 'rgba(4,20,24,0.35)' },
  floatingBottomBar: false,
};

export const darkTheme: Theme = {
  name: 'dark',
  color: darkColor,
  font: darkFont,
  type: {
    displayLgMobile: t(darkFont.display, 28, 34, -0.2),
    headlineLg: t(darkFont.bodyBold, 22, 28),
    headlineMd: t(darkFont.bodyBold, 18, 24),
    titleMd: t(darkFont.bodyBold, 16, 22),
    bodyLg: t(darkFont.body, 16, 24),
    bodyMd: t(darkFont.body, 15, 21),
    labelLg: t(darkFont.label, 14, 20, 0.1),
    labelSm: t(darkFont.label, 13, 18, 0.2),
    monoMd: t(darkFont.label, 14, 20, 0, tab),
    monoSm: t(darkFont.body, 13, 18, 0, tab),
  },
  radius: { sm: 8, md: 14, lg: 20, xl: 24, full: 9999 },
  card: { backgroundColor: darkColor.surfaceLow, borderWidth: 0, borderColor: 'transparent' },
  shadow: { shadowColor: '#000000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.3, shadowRadius: 24, elevation: 4 },
  scrim: { strong: 'rgba(4,10,16,0.78)', soft: 'rgba(4,10,16,0.4)' },
  floatingBottomBar: false,
};

export const THEME_STORAGE_KEY = 'waylo_theme';

/** The scheme to show: 'light'/'dark' as chosen, 'system' follows the device (light when the device says nothing). */
export function resolveScheme(preference: ThemePreference, systemScheme: string | null | undefined): Scheme {
  if (preference === 'light' || preference === 'dark') return preference;
  return systemScheme === 'dark' ? 'dark' : 'light';
}

/** Parses a stored value; nothing stored (or anything unknown) means light, the default theme. */
export function parsePreference(raw: string | null | undefined): ThemePreference {
  return raw === 'dark' || raw === 'system' ? raw : 'light';
}

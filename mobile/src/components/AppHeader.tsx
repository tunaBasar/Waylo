import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { space, MIN_TOUCH } from '@/theme/tokens';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/**
 * Tab variant (no onBack): brand band like SearchHeader with the screen title + optional right node.
 * Stack variant: surface bar, round back button, title, mono subtitle.
 */
export function AppHeader({ title, subtitle, onBack, right }: { title: string; subtitle?: string; onBack?: () => void; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  if (!onBack) return <TabBand title={title} subtitle={subtitle} right={right} />;
  return (
    <View style={[s.bar, { paddingTop: insets.top + space.sm }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Geri')} onPress={onBack} hitSlop={8} style={s.back}>
        <MaterialCommunityIcons name="arrow-left" size={22} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
      </Pressable>
      <View style={s.text}>
        <Text accessibilityRole="header" numberOfLines={1} style={s.titleSm}>{title}</Text>
        {subtitle ? <Text numberOfLines={1} style={s.subtitle}>{subtitle}</Text> : null}
      </View>
      {right ? <View style={s.right}>{right}</View> : null}
    </View>
  );
}

/** Tab variant. Same rule as SearchHeader: band-readable status bar icons only while this screen is focused. */
function TabBand({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { name: themeName } = useTheme();
  const s = useStyles(makeStyles);
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  return (
    <View style={[s.band, { paddingTop: insets.top + space.md }]}>
      {focused ? <StatusBar style={themeName === 'dark' ? 'dark' : 'light'} /> : null}
      <View style={s.text}>
        <Text accessibilityRole="header" numberOfLines={1} style={s.bandTitle}>{title}</Text>
        {subtitle ? <Text numberOfLines={1} style={s.bandSubtitle}>{subtitle}</Text> : null}
      </View>
      {right ? <View style={s.right}>{right}</View> : null}
    </View>
  );
}

/** White 44 pt icon button for the right side of the tab band (same as the bell on SearchHeader). */
export function BandIconButton({ icon, label, onPress }: { icon: React.ComponentProps<typeof MaterialCommunityIcons>['name']; label: string; onPress: () => void }) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={s.bandButton}>
      <MaterialCommunityIcons name={icon} size={24} color={color.onPrimary} accessibilityElementsHidden importantForAccessibility="no" />
    </Pressable>
  );
}

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  band: { backgroundColor: color.primary, paddingHorizontal: space.xl, paddingBottom: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md },
  bandTitle: { ...type.headlineMd, color: color.onPrimary },
  bandSubtitle: { ...type.bodyMd, color: color.onPrimary },
  bandButton: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, alignItems: 'center', justifyContent: 'center', marginRight: -space.sm },
  bar: { backgroundColor: color.surface, paddingHorizontal: space.xl, paddingBottom: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md },
  back: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: 22, borderWidth: 1, borderColor: color.outlineVariant, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  titleSm: { ...type.headlineMd, color: color.onSurface },
  subtitle: { ...type.monoSm, color: color.onSurfaceVariant },
  right: { flexDirection: 'row', alignItems: 'center' },
});

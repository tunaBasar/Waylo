import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from '@/components/Tap';
import { useRouter, usePathname, type Href, type Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BAR_TAB_ROUTE, barItemForRoute, barLabelSize, barPressAction, type BarItem } from '@/components/bottomBarMap';
import { space } from '@/theme/tokens';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

type TabBarFn = NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>;
export type BottomTabBarProps = Parameters<TabBarFn>[0];
type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const ITEMS: { key: BarItem; label: string; icon: IconName; iconOn: IconName }[] = [
  { key: 'home', label: 'Ana Sayfa', icon: 'home-outline', iconOn: 'home' },
  { key: 'explore', label: 'Keşfet', icon: 'compass-outline', iconOn: 'compass' },
  { key: 'trips', label: 'Seyahatlerim', icon: 'briefcase-outline', iconOn: 'briefcase' },
  { key: 'favourites', label: 'Favoriler', icon: 'heart-outline', iconOn: 'heart' },
  { key: 'profile', label: 'Hesap', icon: 'account-outline', iconOn: 'account' },
];

/**
 * D103 tab bar: Ana Sayfa, Keşfet, Seyahatlerim, Favoriler, Hesap. Flights, bus, cars and cart are hidden tabs (opened
 * from the home screen).
 */
export function BottomBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { color, type, floatingBottomBar } = useTheme();
  const s = useStyles(makeStyles);
  const { width } = useWindowDimensions();
  const labelSize = barLabelSize(width);
  const current = state.routes[state.index]?.name ?? '';
  const active = barItemForRoute(current);
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useT();

  const press = (key: BarItem) => {
    const route = state.routes.find((r) => r.name === BAR_TAB_ROUTE[key]);
    if (!route) return;
    const focused = state.routes[state.index]?.key === route.key;
    const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (e.defaultPrevented) return;
    // Re-tapping Seyahatlerim on an order detail returns to the list (the tab's own stack goes back to its first screen).
    const root = `/${BAR_TAB_ROUTE[key]}`;
    const action = barPressAction(focused, pathname, root);
    if (action === 'open') navigateToTab(route.key);
    else if (action === 'popToTop') router.dismissTo(root as Href);
  };

  return (
    <View accessibilityRole="tablist" style={[s.bar, floatingBottomBar ? { marginBottom: 12 + insets.bottom, paddingBottom: space.xs } : { paddingBottom: space.xs + insets.bottom }]}>
      {ITEMS.map((it) => {
        const on = active === it.key;
        return (
          // i5 sorun 8: a tab with its selected state, so the reader says which one is open
          <Pressable key={it.key} accessibilityRole="tab" accessibilityLabel={t(it.label)} accessibilityState={{ selected: on }} onPress={() => press(it.key)} style={s.item}>
            <View style={[s.iconWrap, on && s.iconWrapOn]}>
              <MaterialCommunityIcons name={on ? it.iconOn : it.icon} size={22} color={on ? color.primary : color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[type.labelSm, { fontSize: labelSize, lineHeight: Math.ceil(labelSize * 1.4), letterSpacing: 0, color: on ? color.primary : color.onSurfaceVariant }]}>{t(it.label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = ({ color, radius, floatingBottomBar }: Theme) => StyleSheet.create({
  bar: floatingBottomBar
    ? { flexDirection: 'row', backgroundColor: color.surfaceContainer, borderRadius: radius.xl, marginHorizontal: 12, paddingTop: space.xs }
    : { flexDirection: 'row', backgroundColor: color.surfaceLowest, borderTopWidth: 1, borderTopColor: color.outlineVariant, paddingTop: space.xs },
  item: { flex: 1, paddingHorizontal: 0, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 2 },
  iconWrap: { width: 52, height: 28, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  iconWrapOn: { backgroundColor: floatingBottomBar ? color.primaryContainer : color.surfaceContainer },
});

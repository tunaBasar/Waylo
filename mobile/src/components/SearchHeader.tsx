import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuth } from '@/features/auth/AuthContext';
import { useCart } from '@/features/cart/CartContext';
import { setReturnTo } from '@/features/auth/gate';
import { cartBadge } from '@/features/plan/home';
import { space } from '@/theme/tokens';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import type { TFn } from '@/i18n/i18n';

export type Mode = 'plan' | 'flights' | 'hotels' | 'bus' | 'cars';
type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const modes = (t: TFn): { key: Mode; label: string; icon: IconName }[] => [
  { key: 'plan', label: t('Tatil'), icon: 'palm-tree' },
  { key: 'flights', label: t('Uçak'), icon: 'airplane' },
  { key: 'hotels', label: t('Otel'), icon: 'bed' },
  { key: 'bus', label: t('Otobüs'), icon: 'bus' },
  { key: 'cars', label: t('Araç'), icon: 'car' },
];

/** Brand band (wordmark, greeting, bell) plus the product tabs card that overlaps it. Shared by the five search tabs. */
export function SearchHeader({ active, onLogin }: { active: Mode; onLogin?: () => void }) {
  const router = useRouter();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { items } = useCart();
  const badge = cartBadge(items.length);
  // The cart left the bottom bar (D103): the product screens keep a cart button on their band.
  const openCart = () => { if (user) router.navigate('/cart'); else { setReturnTo('/cart'); router.navigate('/(auth)/login'); } };
  const { color, type, name: themeName } = useTheme();
  // Status bar icons over the band while this tab is focused: white on the brick band (light theme), dark on amber (dark theme).
  // Unmounting on blur hands the bar back to the root StatusBar (theme default).
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const s = useStyles(makeStyles);
  const name = (user as { firstName?: string; name?: string; fullName?: string } | null)?.firstName
    ?? (user as { name?: string } | null)?.name ?? (user as { fullName?: string } | null)?.fullName;
  const greeting = user ? (name ? t('Merhaba, {name}', { name: String(name).split(' ')[0] }) : t('Merhaba')) : t('Seyahatinizi planlayın');
  const go = (m: Mode) => { if (m !== active) router.replace((m === 'plan' ? '/plan' : `/${m}`) as never); };
  return (
    <View>
      {focused ? <StatusBar style={themeName === 'dark' ? 'dark' : 'light'} /> : null}
      <View style={[s.band, { paddingTop: insets.top + space.md }]}>
        <View style={s.bandText}>
          <Text accessibilityRole="header" style={s.brand}>Waylo</Text>
          <Text numberOfLines={1} style={s.greeting}>{greeting}</Text>
        </View>
        {!user && onLogin ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('Giriş yap')} onPress={onLogin} style={s.login}>
            <Text style={s.loginText}>{t('Giriş yap')}</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel={badge ? t('Sepet, {items} ürün', { items: items.length }) : t('Sepet')} onPress={openCart} style={s.bell}>
          <MaterialCommunityIcons name="cart-outline" size={22} color={color.onPrimary} accessibilityElementsHidden importantForAccessibility="no" />
          {badge ? <View style={s.badge}><Text style={s.badgeText}>{badge}</Text></View> : null}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Bildirimler')} onPress={() => router.push('/notifications')} style={s.bell}>
          <MaterialCommunityIcons name="bell-outline" size={22} color={color.onPrimary} accessibilityElementsHidden importantForAccessibility="no" />
        </Pressable>
      </View>
      <View accessibilityRole="tablist" style={s.tabs}>
        {modes(t).map((m) => {
          const on = m.key === active;
          const fg = on ? color.onPrimary : color.onSurfaceVariant;
          return (
            <Pressable key={m.key} accessibilityRole="tab" accessibilityLabel={m.label} accessibilityState={{ selected: on }} onPress={() => go(m.key)} style={[s.tab, on && s.tabOn]}>
              <MaterialCommunityIcons name={m.icon} size={20} color={fg} accessibilityElementsHidden importantForAccessibility="no" />
              <Text numberOfLines={1} style={[type.labelSm, { color: fg }]}>{m.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = ({ color, type, radius, card }: Theme) => StyleSheet.create({
  band: { backgroundColor: color.primary, paddingHorizontal: space.xl, paddingBottom: space.xxxl + space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bandText: { flex: 1 },
  brand: { ...type.displayLgMobile, color: color.onPrimary },
  greeting: { ...type.bodyMd, color: color.onPrimary },
  login: { minHeight: 44, paddingHorizontal: space.lg, borderRadius: radius.full, borderWidth: 1, borderColor: color.onPrimary, justifyContent: 'center' },
  loginText: { ...type.labelLg, color: color.onPrimary },
  bell: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: space.xs, backgroundColor: color.error, alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...type.labelSm, fontSize: 13, lineHeight: 16, color: color.onError },
  tabs: {
    flexDirection: 'row', gap: space.xs, marginHorizontal: space.xl, marginTop: -space.xxl, padding: space.xs, paddingBottom: space.sm,
    borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, backgroundColor: card.backgroundColor,
    borderWidth: card.borderWidth, borderColor: card.borderColor, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.outlineVariant,
  },
  tab: { flex: 1, minHeight: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 2 },
  tabOn: { backgroundColor: color.primary },
  searchCard: {
    marginTop: -space.xl, padding: space.lg, gap: space.md, borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg,
    backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderTopWidth: 0, borderColor: card.borderColor,
  },
});

/**
 * The form half of the search box: continues the tabs card of SearchHeader (same white card, a hairline between).
 * Must be the first child of a scroll content with `padding: space.xl` (its negative top margin removes that gap).
 */
export function SearchCard({ children }: { children: React.ReactNode }) {
  const s = useStyles(makeStyles);
  return <View style={s.searchCard}>{children}</View>;
}

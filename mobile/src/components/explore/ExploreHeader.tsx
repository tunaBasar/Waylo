import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { useAuth } from '@/features/auth/AuthContext';
import { useCart } from '@/features/cart/CartContext';
import { setReturnTo } from '@/features/auth/gate';
import { cartBadge } from '@/features/plan/home';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** Compact D103 tab header (PHOTO-LED-DESIGN-CONTRACT 7.1): title, "Giriş yap" for guests, cart with its count badge. */
export function ExploreHeader({ title, onLogin }: { title: string; onLogin?: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t } = useT();
  const { items } = useCart();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const badge = cartBadge(items.length);
  const openCart = () => { if (user) router.navigate('/cart'); else { setReturnTo('/cart'); router.navigate('/(auth)/login'); } };
  return (
    <View style={[s.bar, { paddingTop: insets.top + space.sm }]}>
      <Text accessibilityRole="header" numberOfLines={1} style={[type.headlineLg, s.title]}>{title}</Text>
      {!user && onLogin ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('Giriş yap')} onPress={onLogin} style={s.login}>
          <Text style={[type.labelLg, { color: color.primary }]}>{t('Giriş yap')}</Text>
        </Pressable>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel={badge ? t('Sepet, {items} ürün', { items: items.length }) : t('Sepet')} onPress={openCart} style={s.iconBtn}>
        <MaterialCommunityIcons name="cart-outline" size={24} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
        {badge ? <View style={s.badge}><Text style={[type.labelSm, s.badgeText]}>{badge}</Text></View> : null}
      </Pressable>
    </View>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  bar: { backgroundColor: color.surface, paddingHorizontal: space.xl, paddingBottom: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1, color: color.onSurface },
  login: { minHeight: MIN_TOUCH, paddingHorizontal: space.lg, borderRadius: radius.full, borderWidth: 1, borderColor: color.outlineVariant, justifyContent: 'center' },
  iconBtn: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: color.outlineVariant },
  badge: { position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: space.xs, backgroundColor: color.error, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 13, lineHeight: 16, color: color.onError },
});

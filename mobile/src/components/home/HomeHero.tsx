import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { PhotoCredit } from '@/components/home/PhotoCredit';
import { cartBadge } from '@/features/plan/home';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

type Props = {
  greeting: string;
  /** Real hotel cover (same API as the popular city cards) and its credit; null shows the teal band. */
  photo: { uri: string; credit: string | null } | null;
  cartCount: number;
  onCart: () => void;
  onLogin?: () => void;
};

/**
 * D103 home hero (PHOTO-LED-DESIGN-CONTRACT 2.1): photo band with a dark scrim, greeting, "Nereye gitmek istersiniz?",
 * the photo credit, and cart (count badge) + bell buttons. The search field overlaps its bottom edge (parent).
 */
export function HomeHero({ greeting, photo, cartCount, onCart, onLogin }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  // White status bar icons over the dark scrim only while this tab is focused (unmount hands the bar back).
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const badge = cartBadge(cartCount);
  return (
    <View style={[s.band, { paddingTop: insets.top + space.sm }]}>
      {focused ? <StatusBar style="light" /> : null}
      {photo ? (
        <>
          <Image accessibilityLabel="" source={{ uri: photo.uri }} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors accessible={false} />
          {/* One AA-safe scrim over the whole photo: brand, icons, greeting and title are all white text on it. */}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color.photoScrim }]} />
        </>
      ) : null}
      <View style={s.topRow}>
        <Text accessibilityRole="header" style={s.brand}>Waylo</Text>
        <View style={{ flex: 1 }} />
        {onLogin ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('Giriş yap')} onPress={onLogin} tone="onColor" style={s.login}>
            <Text style={s.loginText}>{t('Giriş yap')}</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel={badge ? t('Sepet, {items} ürün', { items: cartCount }) : t('Sepet')} onPress={onCart} tone="onColor" style={s.iconBtn}>
          <MaterialCommunityIcons name="cart-outline" size={24} color="#FFFFFF" accessibilityElementsHidden importantForAccessibility="no" />
          {badge ? <View style={s.badge}><Text style={s.badgeText}>{badge}</Text></View> : null}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Bildirimler')} onPress={() => router.push('/notifications')} tone="onColor" style={s.iconBtn}>
          <MaterialCommunityIcons name="bell-outline" size={24} color="#FFFFFF" accessibilityElementsHidden importantForAccessibility="no" />
        </Pressable>
      </View>
      <Text numberOfLines={1} style={s.greeting}>{greeting}</Text>
      <Text accessibilityRole="header" style={s.title}>{t('Nereye gitmek istersiniz?')}</Text>
      {photo ? <PhotoCredit credit={photo.credit} style={s.credit} /> : null}
    </View>
  );
}

const makeStyles = ({ color, type, radius, name }: Theme) => StyleSheet.create({
  // Photo band (teal while the photo loads or without one: dark uses the deep teal so white text stays AA).
  // The bottom padding leaves room for the overlapping search field (negative top margin in the parent).
  band: { backgroundColor: name === 'dark' ? color.primaryContainer : color.primary, paddingHorizontal: space.xl, paddingBottom: space.xxxl + space.xxl + space.sm, overflow: 'hidden' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginBottom: space.lg },
  brand: { ...type.headlineMd, fontFamily: type.displayLgMobile.fontFamily, color: '#FFFFFF' },
  login: { minHeight: MIN_TOUCH, paddingHorizontal: space.lg, borderRadius: radius.full, borderWidth: 1, borderColor: '#FFFFFF', justifyContent: 'center' },
  loginText: { ...type.labelLg, color: '#FFFFFF' },
  iconBtn: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: space.xs, backgroundColor: color.error, alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...type.labelSm, fontSize: 13, lineHeight: 16, color: color.onError },
  greeting: { ...type.bodyLg, color: '#FFFFFF' },
  title: { ...type.displayLgMobile, color: '#FFFFFF', marginTop: space.xs },
  credit: { left: space.xl, bottom: space.xxxl + space.xxl + space.sm - space.xl - 4 },
});

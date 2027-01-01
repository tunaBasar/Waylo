import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';
import { setReturnTo } from '@/features/auth/gate';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { favouriteLabel, setPendingFavourite } from './api';
import { useFavourites } from './FavouritesContext';

/** Heart toggle. Guests go through the login gate and the favourite is added after sign-in. */
export function HeartButton({ hotelId, returnTo, floating, hotelName }: { hotelId: string; returnTo: string; floating?: boolean; hotelName?: string | null }) {
  const { color } = useTheme();
  const { t } = useT();
  const s = useStyles(makeStyles);
  const router = useRouter();
  const { user } = useAuth();
  const fav = useFavourites();
  const on = !!user && fav.isFavourite(hotelId);
  function press() {
    if (!user) {
      setPendingFavourite(hotelId);
      setReturnTo(returnTo);
      router.navigate('/(auth)/login');
      return;
    }
    void fav.toggle(hotelId);
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={favouriteLabel(on, t, hotelName)} accessibilityState={{ selected: on }}
      onPress={press} style={[s.btn, floating && s.floating]}>
      <MaterialCommunityIcons name={on ? 'heart' : 'heart-outline'} size={24} color={on ? color.error : color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
    </Pressable>
  );
}

/** Short error text of a failed toggle, shown once near the list. */
export function FavouriteError() {
  const { color, type } = useTheme();
  const { error } = useFavourites();
  if (!error) return null;
  return <View accessibilityRole="alert"><Text style={[type.bodyMd, { color: color.error }]}>{error}</Text></View>;
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  btn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg },
  floating: { position: 'absolute', top: space.sm, right: space.sm, backgroundColor: color.surface, opacity: 0.95 },
});

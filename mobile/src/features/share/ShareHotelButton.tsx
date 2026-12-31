import { Share, StyleSheet } from 'react-native';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { WEB_URL } from '@/config';
import { MIN_TOUCH } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { hotelShareMessage } from './shareHotel';

/** Opens the system share sheet with the hotel name, city and public link. Hidden when EXPO_PUBLIC_WEB_URL is not set. */
export function ShareHotelButton({ hotel }: { hotel: { id: string; name: string; city?: string | null } }) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const message = hotelShareMessage(WEB_URL, hotel);
  if (!message) return null;
  async function press() {
    try {
      await Share.share({ message: message ?? '' });
    } catch { /* a cancelled or failed share sheet is not an error */ }
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('Oteli paylaş')} onPress={press} style={s.btn}>
      <MaterialCommunityIcons name="share-variant-outline" size={24} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
    </Pressable>
  );
}

const makeStyles = ({ radius }: Theme) => StyleSheet.create({
  btn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg },
});

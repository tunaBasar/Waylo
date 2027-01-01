import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { creditLine } from '@/features/hotels/api';
import { space } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/**
 * Small photo credit pill laid over a photo (D103 1.4: every photo surface shows its credit). Absolute at the bottom
 * left of the nearest positioned parent unless `style` moves it. White text on a dark scrim keeps AA contrast.
 */
export function PhotoCredit({ credit, style }: { credit?: string | null; style?: StyleProp<ViewStyle> }) {
  const { type, scrim } = useTheme();
  const { t } = useT();
  const text = creditLine(credit, t);
  if (!text) return null;
  return (
    <View pointerEvents="none" style={[styles.pill, { backgroundColor: scrim.strong }, style]}>
      <Text numberOfLines={1} style={[type.labelSm, styles.text]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { position: 'absolute', left: space.sm, bottom: space.sm, maxWidth: '92%', paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: 9999 },
  text: { color: '#FFFFFF', fontSize: 13, lineHeight: 17 },
});

import { StyleSheet, Text } from 'react-native';
import { creditLine } from '@/features/hotels/api';
import { space } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeContext';

/** One-line photo credit under a cover photo (plain text). Renders nothing without a credit. */
export function CoverCredit({ credit, padded = true }: { credit?: string | null; padded?: boolean }) {
  const { color, type } = useTheme();
  const text = creditLine(credit);
  if (!text) return null;
  return (
    <Text numberOfLines={1} style={[type.labelSm, { color: color.onSurfaceVariant }, padded && styles.padded]}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  padded: { paddingHorizontal: space.lg, paddingTop: space.sm },
});

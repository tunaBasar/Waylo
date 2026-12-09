import { StyleSheet, Text } from 'react-native';
import { Pressable } from '@/components/Tap';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

/** Compact 44 pt action used in rows (accept, decline, remove, pick). */
export function RowButton({ title, label, onPress, disabled, tone = 'primary' }: { title: string; label?: string; onPress: () => void; disabled?: boolean; tone?: 'primary' | 'neutral' | 'danger' }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const bg = tone === 'primary' ? color.primary : tone === 'danger' ? 'transparent' : color.surfaceContainer;
  const fg = tone === 'primary' ? color.onPrimary : tone === 'danger' ? color.error : color.onSurface;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={[s.btn, { backgroundColor: bg, borderWidth: tone === 'danger' ? 1 : 0, borderColor: color.error, opacity: disabled ? 0.5 : 1 }]}>
      <Text style={[type.labelLg, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

const makeStyles = ({ radius }: Theme) => StyleSheet.create({
  btn: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, borderRadius: radius.md, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center' },
});

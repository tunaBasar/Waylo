import { StyleSheet, Text, View } from 'react-native';
import { Tap } from '@/components/Tap';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

/** Ages from..to as one list: 2..17 for a child, 0..1 for a lap infant. */
export const ageRange = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, k) => from + k);

/**
 * y4: the age of one child in one tap: a grid of all ages (0 to 17, or 2 to 17) instead of a stepper that starts at 5.
 * Shared by every place that asks an age (hotel search, flight party). The grid wraps, so nothing lies under the tab bar.
 */
export function AgePicker({ label, options, value, onPick }: { label: string; options: number[]; value: number | null; onPick: (a: number) => void }) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  return (
    <View style={{ gap: space.xs }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((a) => {
          const on = value === a;
          return (
            <Tap key={a} accessibilityRole="radio" accessibilityLabel={`${label}: ${a}`} accessibilityState={{ selected: on, checked: on }}
              onPress={() => onPick(a)} style={[s.chip, on && s.chipOn]}>
              <Text style={[s.chipText, on && { color: color.onPrimary }]}>{String(a)}</Text>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  fieldLabel: { ...type.labelSm, color: color.onSurfaceVariant },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceContainer },
  chipOn: { backgroundColor: color.primary, borderColor: color.primary },
  chipText: { ...type.labelLg, color: color.onSurface },
});

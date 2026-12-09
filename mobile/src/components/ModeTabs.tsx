import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { space } from '@/theme/tokens';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

export type Mode = 'hotels' | 'flights' | 'cars' | 'bus';
const MODES: { key: Mode; label: string; icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'] }[] = [
  { key: 'hotels', label: 'Otel', icon: 'bed' },
  { key: 'flights', label: 'Uçuş', icon: 'airplane' },
  { key: 'cars', label: 'Araç', icon: 'car' },
  { key: 'bus', label: 'Otobüs', icon: 'bus' },
];

export function ModeTabs({ active, onChange }: { active: Mode; onChange?: (m: Mode) => void }) {
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const go = (m: Mode) => { if (onChange) onChange(m); else if (m !== active) router.replace(`/${m}`); };
  return (
    <View accessibilityRole="tablist" style={s.row}>
      {MODES.map((m) => {
        const on = m.key === active;
        const fg = on ? color.onSurface : color.onSurfaceVariant;
        return (
          <Pressable key={m.key} accessibilityRole="tab" accessibilityLabel={m.label} accessibilityState={{ selected: on }} onPress={() => go(m.key)}
            style={[s.tile, on && s.tileOn]}>
            <MaterialCommunityIcons name={m.icon} size={18} color={on ? color.primary : fg} accessibilityElementsHidden importantForAccessibility="no" />
            <Text numberOfLines={1} style={[type.labelLg, { color: fg }]}>{m.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = ({ color, radius, card }: Theme) => StyleSheet.create({
  // One quiet track (segmented control); the selected segment is a lifted surface, not a filled colour block.
  row: { flexDirection: 'row', gap: space.xs, marginHorizontal: space.xl, marginVertical: space.sm, padding: space.xs, borderRadius: radius.md, backgroundColor: color.surfaceContainer },
  tile: { flex: 1, minHeight: 44, borderRadius: radius.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, paddingHorizontal: space.xs },
  tileOn: { backgroundColor: card.backgroundColor === color.surfaceLowest ? color.surfaceLowest : color.surfaceHigh },
});

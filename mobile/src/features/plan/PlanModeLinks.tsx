import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { Mode } from '@/components/ModeTabs';
import { space } from '@/theme/tokens';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

const MODES: { key: Mode; label: string; icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'] }[] = [
  { key: 'hotels', label: 'Otel', icon: 'bed' },
  { key: 'flights', label: 'Uçuş', icon: 'airplane' },
  { key: 'cars', label: 'Araç', icon: 'car' },
  { key: 'bus', label: 'Otobüs', icon: 'bus' },
];

/** The ModeTabs tiles on the planner, none selected (the planner is not one of the four classic modes). */
export function PlanModeLinks() {
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  return (
    <View style={s.row}>
      {MODES.map((m) => (
        <Pressable key={m.key} accessibilityRole="button" accessibilityLabel={`Sadece ${m.label.toLocaleLowerCase('tr-TR')} ara`} onPress={() => router.navigate(`/${m.key}`)} style={s.tile}>
          <MaterialCommunityIcons name={m.icon} size={24} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{m.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const makeStyles = ({ radius, card }: Theme) => StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm },
  tile: { flex: 1, aspectRatio: 1, maxHeight: 84, minHeight: 64, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', gap: space.xs, backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor },
});

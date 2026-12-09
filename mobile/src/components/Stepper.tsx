import { Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { space } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeContext';

export function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const { color, type, radius } = useTheme();
  const btn = (icon: 'minus' | 'plus', d: number, ok: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} ${d > 0 ? 'artır' : 'azalt'}`} accessibilityState={{ disabled: !ok }} disabled={!ok} onPress={() => onChange(value + d)}
      style={{ width: 44, height: 44, borderRadius: radius.full, backgroundColor: color.surfaceContainer, alignItems: 'center', justifyContent: 'center', opacity: ok ? 1 : 0.4 }}>
      <MaterialCommunityIcons name={icon} size={20} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text style={[type.labelLg, { flex: 1, color: color.onSurface }]}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        {btn('minus', -1, value > min)}
        <Text accessibilityLabel={`${label} sayısı`} style={[type.monoMd, { minWidth: 24, textAlign: 'center', color: color.onSurface }]}>{value}</Text>
        {btn('plus', 1, value < max)}
      </View>
    </View>
  );
}

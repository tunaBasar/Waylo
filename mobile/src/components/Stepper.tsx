import { useEffect, useRef } from 'react';
import { Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { space } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

export function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const { color, type, radius } = useTheme();
  const { t } = useT();
  // y4/i2: fast taps before the new value came back count from the last value sent, once each, never from a stale one
  const sent = useRef(value);
  const latest = useRef(value);
  useEffect(() => { latest.current = value; sent.current = value; }, [value]);
  const step = (d: number) => {
    const n = sent.current + d;
    if (n < min || n > max) return;
    sent.current = n;
    onChange(n);
    // a value the screen did not take (kept in range elsewhere) must not stay counted
    setTimeout(() => { sent.current = latest.current; }, 400);
  };
  const btn = (icon: 'minus' | 'plus', d: number, ok: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={d > 0 ? t('{label} artır', { label }) : t('{label} azalt', { label })} accessibilityState={{ disabled: !ok }} disabled={!ok} onPress={() => step(d)}
      style={{ width: 44, height: 44, borderRadius: radius.full, backgroundColor: color.surfaceContainer, alignItems: 'center', justifyContent: 'center', opacity: ok ? 1 : 0.4 }}>
      <MaterialCommunityIcons name={icon} size={20} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text style={[type.labelLg, { flex: 1, color: color.onSurface }]}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        {btn('minus', -1, value > min)}
        <Text accessibilityLabel={t('{label} sayısı', { label })} style={[type.monoMd, { minWidth: 24, textAlign: 'center', color: color.onSurface }]}>{value}</Text>
        {btn('plus', 1, value < max)}
      </View>
    </View>
  );
}

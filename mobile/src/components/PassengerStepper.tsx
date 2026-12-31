import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { MAX_FLIGHT_PASSENGERS, MIN_FLIGHT_PASSENGERS } from '@/features/flights/passengers';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** "Yolcu" stepper, 1 to 9. The count is announced as the value of the middle text. */
export function PassengerStepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const atMin = value <= MIN_FLIGHT_PASSENGERS;
  const atMax = value >= MAX_FLIGHT_PASSENGERS;
  return (
    <View style={s.row}>
      <Text style={s.label}>{t('Yolcu')}</Text>
      <View style={s.stepper}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Yolcu sayısını azalt')} accessibilityState={{ disabled: atMin }} disabled={atMin}
          onPress={() => onChange(Math.max(MIN_FLIGHT_PASSENGERS, value - 1))} style={[s.btn, atMin && s.btnOff]}>
          <MaterialCommunityIcons name="minus" size={20} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
        </Pressable>
        <Text accessibilityRole="text" accessibilityLabel={t('{count} yolcu', { count: value })} accessibilityLiveRegion="polite" style={s.count}>{String(value)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Yolcu sayısını artır')} accessibilityState={{ disabled: atMax }} disabled={atMax}
          onPress={() => onChange(Math.min(MAX_FLIGHT_PASSENGERS, value + 1))} style={[s.btn, atMax && s.btnOff]}>
          <MaterialCommunityIcons name="plus" size={20} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
        </Pressable>
      </View>
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  label: { ...type.labelLg, color: color.onSurface },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  btn: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: color.surfaceContainer, borderWidth: 1, borderColor: color.outlineVariant },
  btnOff: { opacity: 0.4 },
  count: { ...type.monoMd, color: color.onSurface, minWidth: 28, textAlign: 'center' },
});

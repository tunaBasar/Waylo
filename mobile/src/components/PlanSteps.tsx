import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { stepStates, stepsA11yText, type PlanStepKey } from '@/features/plan/flow';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** "Otel · Ulaşım · Araç · Sepet" with the done steps checked (TRIP-FLOW-CONTRACT.md section 2). */
export function PlanSteps({ current }: { current: PlanStepKey }) {
  const { color, type } = useTheme();
  const { t } = useT();
  const s = useStyles(makeStyles);
  const steps = stepStates(current);
  return (
    <View style={s.row} accessible accessibilityRole="progressbar" accessibilityLabel={stepsA11yText(current, t)}>
      {steps.map((st, i) => {
        const tone = st.state === 'todo' ? color.onSurfaceVariant : color.primary;
        return (
          <View key={st.key} style={s.item}>
            {i > 0 ? <View style={[s.line, { backgroundColor: st.state === 'todo' ? color.outlineVariant : color.primary }]} /> : null}
            <View style={[s.dot, st.state === 'current' ? { backgroundColor: color.primary, borderColor: color.primary } : st.state === 'done' ? { borderColor: color.primary } : { borderColor: color.outlineVariant }]}>
              {st.state === 'done'
                ? <MaterialCommunityIcons name="check" size={14} color={color.primary} />
                : <Text style={[type.labelSm, { color: st.state === 'current' ? color.onPrimary : color.onSurfaceVariant }]}>{i + 1}</Text>}
            </View>
            <Text numberOfLines={1} style={[type.labelSm, { color: tone, fontWeight: st.state === 'current' ? '700' : '400' }]}>{t(st.label)}</Text>
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = ({ radius }: Theme) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexShrink: 1 },
  line: { width: 12, height: 2, borderRadius: 1 },
  dot: { width: 22, height: 22, borderRadius: radius.full, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});

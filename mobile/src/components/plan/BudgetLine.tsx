// z4: the plan's total budget next to a total (cart, Bütçe tab of the trip plan). A note only: nothing is blocked.
// Change and remove in place; the budget lives with the plan (app memory, like the plan itself). Web: components/trip/BudgetLine.
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Field } from '@/components/ui';
import { money } from '@/features/format';
import { usePlan } from '@/features/plan/PlanContext';
import { BUDGET_ADD_TEXT, BUDGET_CANCEL_TEXT, BUDGET_CHANGE_TEXT, BUDGET_FIELD_TEXT, BUDGET_REMOVE_TEXT, BUDGET_SAVE_TEXT, budgetLine, parseBudget } from '@/features/plan/budgetLine';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';
import { space } from '@/theme/theme';

export function BudgetLine({ total }: { total: { amount: number; currency: string } | null | undefined }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const { plan, setBudget } = usePlan();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  if (!plan) return null;
  if (editing) {
    return (
      <View style={{ gap: space.sm }}>
        <Field label={t(BUDGET_FIELD_TEXT)} keyboardType="number-pad" value={text} onChangeText={setText} autoFocus />
        <Button title={t(BUDGET_SAVE_TEXT)} onPress={() => { setBudget(parseBudget(text)); setEditing(false); }} />
        <Button kind="secondary" title={t(BUDGET_CANCEL_TEXT)} onPress={() => setEditing(false)} />
      </View>
    );
  }
  if (!plan.budget) return <Button kind="secondary" title={t(BUDGET_ADD_TEXT)} onPress={() => { setText(''); setEditing(true); }} />;
  const l = budgetLine(plan.budget, total, (n) => money(n, 'TRY'), t);
  return (
    <View style={{ gap: space.sm }}>
      <Text accessibilityLiveRegion="polite" style={[type.bodyMd, { color: l.over ? color.error : color.onSurface, fontWeight: '600' }]}>{l.text}</Text>
      <Button kind="secondary" title={t(BUDGET_CHANGE_TEXT)} onPress={() => { setText(String(plan.budget)); setEditing(true); }} />
      <Button kind="secondary" title={t(BUDGET_REMOVE_TEXT)} onPress={() => setBudget(null)} />
    </View>
  );
}

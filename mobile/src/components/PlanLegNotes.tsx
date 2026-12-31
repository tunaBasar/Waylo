import { Text, View } from 'react-native';
import type { CartItem } from '@/api';
import { activeStay, usePlan } from '@/features/plan/PlanContext';
import { legNotes, type PlanLegFields } from '@/features/plan/plan';
import { space } from '@/theme/theme';
import { useTheme } from '@/theme/ThemeContext';

/** Hints under a planned bus or flight leg (PERSONA-FIXES 12.2, 12.3): seats for the party, nights on the road. Information only. */
export function PlanLegNotes({ item, plan }: { item: CartItem; plan: PlanLegFields | null | undefined }) {
  const { color, type, radius } = useTheme();
  const notes = legNotes(item, plan);
  if (notes.length === 0) return null;
  return (
    <View accessibilityRole="text" style={{ gap: space.xs, backgroundColor: color.warningContainer, padding: space.md, borderRadius: radius.md }}>
      {notes.map((n) => <Text key={n} style={[type.bodyMd, { color: color.onWarningContainer }]}>{n}</Text>)}
    </View>
  );
}

/** The same hints in the cart, for the current plan. */
export function CartPlanLegNotes({ item }: { item: CartItem }) {
  const { plan } = usePlan();
  return <PlanLegNotes item={item} plan={activeStay(plan)} />;
}

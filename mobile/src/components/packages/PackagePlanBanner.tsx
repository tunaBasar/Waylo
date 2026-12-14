import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { usePlan } from '@/features/plan/PlanContext';
import { PACKAGE_BADGE, tagText } from '@/features/packages/curatedPackages';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

/** Small "Hazır paket: {title}" line on the planner screens while a package preset is active (D118 section 7). */
export function PackagePlanBanner() {
  const { plan } = usePlan();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const preset = plan?.curatedPackage;
  if (!preset) return null;
  return (
    <View accessible accessibilityLabel={tagText(preset.title)} style={s.banner}>
      <MaterialCommunityIcons name="package-variant-closed" size={20} color={color.onPrimaryContainer} accessibilityElementsHidden importantForAccessibility="no" />
      <Text numberOfLines={2} style={[type.labelLg, { color: color.onPrimaryContainer, flex: 1 }]}>{tagText(preset.title)}</Text>
    </View>
  );
}

/** "Pakette" badge next to the package's choice on a planner step. */
export function PackageBadge() {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  return (
    <View style={s.badge}>
      <Text style={[type.labelSm, { color: color.onPrimaryContainer }]}>{PACKAGE_BADGE}</Text>
    </View>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, backgroundColor: color.primaryContainer },
  badge: { alignSelf: 'flex-start', backgroundColor: color.primaryContainer, borderRadius: radius.full, paddingHorizontal: space.sm, paddingVertical: 2 },
});

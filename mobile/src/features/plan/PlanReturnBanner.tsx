import { Pressable, StyleSheet, Text } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { activeStay, usePlan } from '@/features/plan/PlanContext';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** "Tatil planına dön" on a classic search tab, only while a plan with a stay is active. */
export function PlanReturnBanner() {
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { plan } = usePlan();
  const { t } = useT();
  if (!activeStay(plan)) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('Tatil planına dön')} onPress={() => router.navigate('/plan/transport' as Href)} style={s.bar}>
      <MaterialCommunityIcons name="arrow-left" size={18} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
      <Text style={[type.labelLg, { color: color.primary }]}>{t('Tatil planına dön')}</Text>
    </Pressable>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  bar: { minHeight: MIN_TOUCH, marginHorizontal: space.xl, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: color.surfaceContainer },
});

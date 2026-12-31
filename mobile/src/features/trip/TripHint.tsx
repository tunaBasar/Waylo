import { StyleSheet, Text, View } from 'react-native';
import { Tap } from '@/components/Tap';
import { TRIP_CLEAR_LABEL, TRIP_CLEAR_TEXT, TRIP_HINT_TEXT } from '@/features/trip/trip';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** Contract 4: one muted line above the search button while the untouched form holds trip context values. */
export function TripHint({ visible, onClear }: { visible: boolean; onClear: () => void }) {
  const s = useStyles(makeStyles);
  const { t } = useT();
  if (!visible) return null;
  return (
    <View style={s.row}>
      <Text style={s.text}>{t(TRIP_HINT_TEXT)}</Text>
      <Tap accessibilityRole="button" accessibilityLabel={t(TRIP_CLEAR_LABEL)} onPress={onClear} style={s.clear}>
        <Text style={s.clearText}>{t(TRIP_CLEAR_TEXT)}</Text>
      </Tap>
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: space.xs },
  text: { ...type.bodyMd, color: color.onSurfaceVariant, flexShrink: 1 },
  clear: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, paddingHorizontal: space.sm, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  clearText: { ...type.labelLg, color: color.primary, textDecorationLine: 'underline' },
});

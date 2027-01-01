import { createElement, useState } from 'react';
import { typedLocalDate } from '@/features/typedDate';
import { Platform, StyleSheet, Text, View } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Pressable } from '@/components/Tap';
import { DateField } from '@/components/DateField';
import { isoDate } from '@/features/dates';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { translate } from '@/i18n/i18n';

export const OPTIONAL_DATE_EMPTY = translate(null, 'tr', 'Seçin');

/**
 * PERSONA-FIXES 8.5: a date that starts empty ("Seçin"). The first tap only opens the picker at `start`; a value
 * exists only after the person confirmed a day in it (cancel leaves it empty). Nothing is ever filled in for them.
 */
export function OptionalDateField({ label, value, start, onChange }: { label: string; value: Date | null; start: Date; onChange: (d: Date) => void }) {
  const s = useStyles(makeStyles);
  const { t } = useT();
  const empty_ = t(OPTIONAL_DATE_EMPTY);
  const [open, setOpen] = useState(false);
  if (value) return <DateField label={label} value={value} onChange={onChange} />;
  const empty = (
    <View style={{ gap: space.xs }}>
      <Text style={s.label}>{label}</Text>
      <View style={s.pick}><Text style={s.pickText}>{empty_}</Text></View>
    </View>
  );
  if (Platform.OS === 'web') {
    return (
      <View>
        {empty}
        {createElement('input', {
          type: 'date', value: '', 'aria-label': `${label}: ${empty_}`,
          style: { position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', border: 0, padding: 0, margin: 0 },
          onClick: (e: { currentTarget: { showPicker?: () => void } }) => { try { e.currentTarget.showPicker?.(); } catch { /* not allowed */ } },
          onChange: (e: { target: { value: string } }) => {
            // only a complete year (1900 or later) counts: a half typed year must not swap the field under the cursor
            const next = typedLocalDate(e.target.value);
            if (next) onChange(next);
          },
        })}
      </View>
    );
  }
  const handle = (e: DateTimePickerEvent, picked?: Date) => {
    setOpen(false);
    if (e.type === 'set' && picked) onChange(new Date(picked.getFullYear(), picked.getMonth(), picked.getDate()));
  };
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${empty_}`} accessibilityHint={t('Tarih seçiciyi açar')} onPress={() => setOpen(true)}>
        {empty}
      </Pressable>
      {open ? <DateTimePicker testID={`picker-${isoDate(start)}`} value={start} mode="date" onChange={handle} /> : null}
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  label: { ...type.labelSm, color: color.onSurfaceVariant },
  pick: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  pickText: { ...type.bodyLg, color: color.onSurfaceVariant },
});

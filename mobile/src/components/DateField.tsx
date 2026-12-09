import { createElement, useState } from 'react';
import { Platform, Text, View, StyleSheet } from 'react-native';
import { Pressable } from '@/components/Tap';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { space } from '@/theme/tokens';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { fmtTime, isoDate } from '@/features/dates';

const p2 = (n: number) => String(n).padStart(2, '0');

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const DAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

/**
 * Turkish date text for field rows: "16 Aralık Çarşamba"; compact "16 Ara Çar"; another year adds the year
 * ("3 Mart 2001 Cumartesi"). No Intl, so Hermes and the web render the same text.
 */
export function longTrDate(d: Date, compact = false, now: Date = new Date()): string {
  const month = compact ? MONTHS[d.getMonth()].slice(0, 3) : MONTHS[d.getMonth()];
  const day = (compact ? DAYS_SHORT : DAYS)[d.getDay()];
  const year = d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${d.getDate()} ${month}${year} ${day}`;
}

/**
 * Date or date+time field row (icon, small label, Turkish value). Native: system picker. Web: an invisible
 * <input type=date|datetime-local> over the row opens the browser picker, so the US "12/16/2026" text never shows.
 */
export function DateField({ label, value, onChange, mode = 'date', minimumDate, compact = false }: {
  label: string; value: Date; onChange: (d: Date) => void; mode?: 'date' | 'datetime'; minimumDate?: Date; compact?: boolean;
}) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const [show, setShow] = useState<null | 'date' | 'time'>(null);
  const text = mode === 'date' ? longTrDate(value, compact) : `${longTrDate(value, true)}, ${fmtTime(value)}`;
  const body = (
    <>
      <MaterialCommunityIcons name="calendar-blank-outline" size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={s.label}>{label}</Text>
        <Text numberOfLines={1} style={[type.titleMd, { color: color.onSurface }]}>{text}</Text>
      </View>
    </>
  );

  if (Platform.OS === 'web') {
    const v = mode === 'date' ? isoDate(value) : `${isoDate(value)}T${p2(value.getHours())}:${p2(value.getMinutes())}`;
    return (
      <View style={s.input}>
        {body}
        {createElement('input', {
          type: mode === 'date' ? 'date' : 'datetime-local', value: v, 'aria-label': `${label}: ${text}`,
          min: minimumDate ? isoDate(minimumDate) : undefined,
          style: { position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', border: 0, padding: 0, margin: 0 },
          onClick: (e: { currentTarget: { showPicker?: () => void } }) => { try { e.currentTarget.showPicker?.(); } catch { /* not allowed */ } },
          onChange: (e: { target: { value: string } }) => {
            const t = e.target.value;
            if (!t) return;
            const [dp, tp] = t.split('T');
            const [y, m, d] = dp.split('-').map(Number);
            const [hh, mm] = (tp ?? '00:00').split(':').map(Number);
            onChange(new Date(y, m - 1, d, hh, mm));
          },
        })}
      </View>
    );
  }

  const handle = (kind: 'date' | 'time') => (e: DateTimePickerEvent, picked?: Date) => {
    setShow(null);
    if (e.type !== 'set' || !picked) return;
    const next = new Date(value);
    if (kind === 'date') next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
    else next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    onChange(next);
    if (kind === 'date' && mode === 'datetime') setTimeout(() => setShow('time'), 0);
  };

  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${text}`} onPress={() => setShow('date')} style={s.input}>
        {body}
      </Pressable>
      {show && (
        <DateTimePicker value={value} mode={show} minimumDate={minimumDate} is24Hour onChange={handle(show)} />
      )}
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  label: { ...type.labelSm, color: color.onSurfaceVariant },
  input: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: color.surfaceLowest, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, paddingHorizontal: space.md, paddingVertical: space.sm },
});

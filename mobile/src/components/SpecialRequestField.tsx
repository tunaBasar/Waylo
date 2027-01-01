import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { Field, FieldError, FieldHint } from '@/components/ui';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import {
  LATE_HOURS, OTHER_GUESTS_HINT, OTHER_GUESTS_LABEL, QUICK_CHOICES, SPECIAL_REQUEST_HEALTH_HINT, SPECIAL_REQUEST_LABEL,
  SPECIAL_REQUEST_MAX, SPECIAL_REQUEST_NOTICE, appendSentence, choiceSentence, guestNameProblem, specialTextProblem,
  type SpecialDraft, type SpecialVertical,
} from '@/features/specialRequests/specialRequests';

/**
 * D129 "Özel istek" of one HOTEL, CAR or BUS booking line, twin of the web's SpecialRequestField: quick choices that
 * write neutral sentences, the notice and the health hint; HOTEL also takes further guest names. Never changes a price.
 */
export function SpecialRequestField({ vertical, value, onChange, otherGuests = 0, compact = false }: {
  vertical: SpecialVertical; value: SpecialDraft; onChange: (next: SpecialDraft) => void; otherGuests?: number; compact?: boolean;
}) {
  const { t } = useT();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const [open, setOpen] = useState(!compact || !!value.text || (value.guestNames ?? []).flat().some(Boolean));
  const [hour, setHour] = useState(4);
  const problem = specialTextProblem(value.text, SPECIAL_REQUEST_MAX, t);
  const names = value.guestNames?.[0] ?? [];
  const slots = vertical === 'HOTEL' ? otherGuests : 0;

  if (!open) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={vertical === 'HOTEL' ? t('Özel istek veya misafir adı ekleyin') : t('Özel istek ekleyin')} onPress={() => setOpen(true)} style={({ pressed }) => [s.chip, pressed && s.pressed]}>
        <Text style={[type.labelLg, { color: color.primary }]}>{vertical === 'HOTEL' ? t('Özel istek veya misafir adı ekleyin') : t('Özel istek ekleyin')}</Text>
      </Pressable>
    );
  }

  const setName = (k: number, v: string) => {
    const next = Array.from({ length: slots }, (_, i) => (i === k ? v : names[i] ?? ''));
    onChange({ ...value, guestNames: [next] });
  };

  return (
    <View style={{ gap: space.sm }}>
      {slots > 0 ? (
        <View style={{ gap: space.xs }}>
          <Text style={[type.labelLg, { color: color.onSurfaceVariant }]}>{t(OTHER_GUESTS_LABEL)}</Text>
          {Array.from({ length: slots }, (_, k) => (
            <View key={k}>
              <Field label={t('{n}. misafirin adı ve soyadı', { n: k + 2 })} value={names[k] ?? ''} maxLength={100}
                autoCapitalize="words" onChangeText={v => setName(k, v)} />
              <FieldError message={guestNameProblem(names[k] ?? '', t)} />
            </View>
          ))}
          <FieldHint>{t(OTHER_GUESTS_HINT)}</FieldHint>
        </View>
      ) : null}
      <Text style={[type.labelLg, { color: color.onSurfaceVariant }]}>{t(SPECIAL_REQUEST_LABEL)}</Text>
      <View style={s.chips} accessibilityLabel={t('Hazır istekler')}>
        {QUICK_CHOICES[vertical].map(c => (
          <Pressable key={c.key} accessibilityRole="button" accessibilityLabel={t(c.label)}
            onPress={() => onChange({ ...value, text: appendSentence(value.text, choiceSentence(c, LATE_HOURS[hour], t)) })}
            style={({ pressed }) => [s.chip, pressed && s.pressed]}>
            <Text style={[type.labelLg, { color: color.onSurface }]}>{`+ ${t(c.label)}${vertical === 'HOTEL' && c.key === 'late' ? ` (${LATE_HOURS[hour]})` : ''}`}</Text>
          </Pressable>
        ))}
        {vertical === 'HOTEL' ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('Tahmini giriş saati')}
            accessibilityValue={{ text: LATE_HOURS[hour] }}
            onPress={() => setHour(h => (h + 1) % LATE_HOURS.length)} style={({ pressed }) => [s.chip, pressed && s.pressed]}>
            <Text style={[type.labelLg, { color: color.onSurfaceVariant }]}>{`${t('Tahmini giriş saati')}: ${LATE_HOURS[hour]}`}</Text>
          </Pressable>
        ) : null}
      </View>
      <TextInput accessibilityLabel={t(SPECIAL_REQUEST_LABEL)} value={value.text} maxLength={SPECIAL_REQUEST_MAX} multiline
        onChangeText={v => onChange({ ...value, text: v })} placeholderTextColor={color.outline} selectionColor={color.primary}
        style={[s.area, { color: color.onSurface, borderColor: problem ? color.error : color.outlineVariant }]} />
      <FieldError message={problem} />
      <FieldHint>{`${t(SPECIAL_REQUEST_NOTICE)} ${t(SPECIAL_REQUEST_HEALTH_HINT)} ${value.text.length}/${SPECIAL_REQUEST_MAX}`}</FieldHint>
    </View>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surface },
  pressed: { opacity: 0.6 },
  area: { minHeight: 88, borderWidth: 1, borderRadius: radius.md, padding: space.md, textAlignVertical: 'top', fontSize: 15 },
});

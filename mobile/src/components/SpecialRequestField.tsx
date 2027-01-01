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
export function SpecialRequestField({ vertical, value, onChange, roomSlots = [], compact = false, namesOnly = false }: {
  vertical: SpecialVertical; value: SpecialDraft; onChange: (next: SpecialDraft) => void; roomSlots?: number[]; compact?: boolean;
  /** contract 4.1: after payment only the names can change */
  namesOnly?: boolean;
}) {
  const { t } = useT();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const slots = vertical === 'HOTEL' ? roomSlots : [];
  const several = slots.length >= 2;
  const [open, setOpen] = useState(!compact || several || !!value.text || (value.guestNames ?? []).flat().some(Boolean));
  const [hour, setHour] = useState(4);
  const problem = specialTextProblem(value.text, SPECIAL_REQUEST_MAX, t);

  if (!open) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={vertical === 'HOTEL' ? t('Özel istek veya misafir adı ekleyin') : t('Özel istek ekleyin')} onPress={() => setOpen(true)} style={({ pressed }) => [s.chip, pressed && s.pressed]}>
        <Text style={[type.labelLg, { color: color.primary }]}>{vertical === 'HOTEL' ? t('Özel istek veya misafir adı ekleyin') : t('Özel istek ekleyin')}</Text>
      </Pressable>
    );
  }

  const setName = (room: number, k: number, v: string) => {
    const next = slots.map((n, r) => Array.from({ length: n }, (_, i) => (r === room && i === k ? v : value.guestNames?.[r]?.[i] ?? '')));
    onChange({ ...value, guestNames: next });
  };

  return (
    <View style={{ gap: space.sm }}>
      {slots.some((n) => n > 0) ? (
        <View style={{ gap: space.xs }}>
          <Text style={[type.labelLg, { color: color.onSurfaceVariant }]}>{several ? t('Odalardaki misafirler') : t(OTHER_GUESTS_LABEL)}</Text>
          {slots.map((n, room) => (n > 0 ? (
            <View key={room} style={{ gap: space.xs }}>
              {several ? <Text style={[type.labelLg, { color: color.onSurface }]}>{t('{n}. oda', { n: room + 1 })}</Text> : null}
              {Array.from({ length: n }, (_, k) => {
                const v = value.guestNames?.[room]?.[k] ?? '';
                const label = several && room > 0 && k === 0 ? t('{n}. oda, misafir adı ve soyadı', { n: room + 1 })
                  : several ? t('{n}. oda, diğer misafir (isteğe bağlı)', { n: room + 1 }) : t('{n}. misafirin adı ve soyadı', { n: k + 2 });
                return (
                  <View key={k}>
                    <Field label={label} value={v} maxLength={100} autoCapitalize="words" onChangeText={(x) => setName(room, k, x)} />
                    <FieldError message={guestNameProblem(v, t)} />
                  </View>
                );
              })}
            </View>
          ) : null))}
          <FieldHint>{t(OTHER_GUESTS_HINT)}</FieldHint>
        </View>
      ) : null}
      {namesOnly ? null : <>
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
      </>}
    </View>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surface },
  pressed: { opacity: 0.6 },
  area: { minHeight: 88, borderWidth: 1, borderRadius: radius.md, padding: space.md, textAlignVertical: 'top', fontSize: 15 },
});

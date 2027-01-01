import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { Field, FieldError } from '@/components/ui';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { isoToTrDate } from '@/features/travellers/helpers';
import { birthSeparator, birthTextToIso, birthTypedError, dotBirthText } from '@/features/birthTyping';
import { guardianCandidates, guardianErrors, needsGuardian, GUARDIAN_NOTE, type GuardianFields as Fields } from '@/features/bus/guardian';

/**
 * DECISIONS-3112 3.1, twin of the web BusGuardianFields: birth date of one bus passenger and, for a minor on the
 * departure day, the guardian. An adult of the same purchase can be chosen, then only the phone is asked.
 * Values live in the parent's picked state (memory only, never persisted).
 */
export function GuardianFields<T extends Fields & { firstName: string; lastName: string }>({ p, all, day, onChange }: {
  p: T; all: T[]; day: string; onChange: (patch: Partial<Fields>) => void;
}) {
  const s = useStyles(makeStyles);
  const [text, setText] = useState(isoToTrDate(p.birthDate));
  const [left, setLeft] = useState(false);
  // a saved traveller chip fills the ISO date: show it unless the typed text already means the same day
  const [seen, setSeen] = useState(p.birthDate);
  if (seen !== p.birthDate) {
    setSeen(p.birthDate);
    if (p.birthDate && p.birthDate !== 'invalid' && (birthTextToIso(text) ?? '') !== p.birthDate) setText(isoToTrDate(p.birthDate));
  }
  const errs = guardianErrors(p, all, day);
  const minor = needsGuardian(p.birthDate, day);
  const candidates = guardianCandidates(all, p.seatNo, day);
  const { t: tx } = useT();
  const tm = (m: string | undefined) => (m ? tx(m) : null);
  return (
    <View style={s.wrap}>
      <Field label={tx('Doğum tarihi (GG.AA.YYYY)')} accessibilityLabel={tx('Koltuk {seat} doğum tarihi', { seat: p.seatNo })} value={text} placeholder={`01${birthSeparator(tx)}05${birthSeparator(tx)}1990`}
        keyboardType="numbers-and-punctuation" maxLength={10}
        onBlur={() => setLeft(true)}
        onChangeText={(raw) => { const t = dotBirthText(raw, birthSeparator(tx)); setText(t); onChange({ birthDate: t.trim() ? (birthTextToIso(t) ?? 'invalid') : '' }); }} />
      <FieldError message={left && birthTypedError(text) ? tx(birthTypedError(text) as string) : text.trim().length >= 10 || p.birthDate || left ? tm(errs.birthDate) : null} />
      {minor ? (
        <View style={s.box} accessibilityLabel={tx('Koltuk {seat} veli bilgisi', { seat: p.seatNo })}>
          <Text style={s.title}>{tx('Veli bilgisi')}</Text>
          <Text style={s.hint}>{tx(GUARDIAN_NOTE)}</Text>
          {candidates.length > 0 ? (
            <View style={s.options}>
              {candidates.map((c) => {
                const on = p.guardianSeatNo === c.seatNo;
                const name = `${c.firstName} ${c.lastName}`.trim() || tx('Koltuk {seat}', { seat: c.seatNo });
                return (
                  <Pressable key={c.seatNo} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={tx('Veli: {name}', { name })}
                    style={[s.option, on ? s.optionOn : null]} onPress={() => onChange({ guardianSeatNo: on ? null : c.seatNo })}>
                    <Text style={s.optionText}>{tx('{name} (koltuk {seat})', { name, seat: c.seatNo })}</Text>
                  </Pressable>
                );
              })}
              <Pressable accessibilityRole="radio" accessibilityState={{ selected: p.guardianSeatNo === null }} accessibilityLabel={tx('Başka biri')}
                style={[s.option, p.guardianSeatNo === null ? s.optionOn : null]} onPress={() => onChange({ guardianSeatNo: null })}>
                <Text style={s.optionText}>{tx('Başka biri')}</Text>
              </Pressable>
            </View>
          ) : null}
          <FieldError message={tm(errs.guardianSeatNo)} />
          {p.guardianSeatNo === null ? (
            <>
              <Field label={tx('Velinin adı soyadı')} accessibilityLabel={tx('Koltuk {seat} velinin adı soyadı', { seat: p.seatNo })} value={p.guardianName} maxLength={150}
                autoCorrect={false} onChangeText={(t) => onChange({ guardianName: t })} />
              <FieldError message={p.guardianName ? tm(errs.guardianName) : null} />
            </>
          ) : null}
          <Field label={tx('Velinin telefonu')} accessibilityLabel={tx('Koltuk {seat} velinin telefonu', { seat: p.seatNo })} value={p.guardianPhone} maxLength={30}
            keyboardType="phone-pad" onChangeText={(t) => onChange({ guardianPhone: t })} />
          <FieldError message={p.guardianPhone ? tm(errs.guardianPhone) : null} />
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  wrap: { gap: space.sm },
  box: { gap: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, padding: space.md },
  title: { ...type.labelLg, color: color.onSurface },
  hint: { ...type.labelSm, color: color.onSurfaceVariant },
  options: { gap: space.xs },
  option: { minHeight: MIN_TOUCH, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest, paddingHorizontal: space.md, justifyContent: 'center' },
  optionOn: { borderColor: color.primary, borderWidth: 2 },
  optionText: { ...type.labelLg, color: color.onSurface },
});

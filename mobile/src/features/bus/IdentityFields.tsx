import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { Field, FieldError } from '@/components/ui';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { filterNationalities, identityError, nationalityName, type IdentityInput } from '@/features/bus/identity';
import { useT } from '@/i18n/LanguageContext';

/**
 * Identity inputs of one passenger card: T.C. Kimlik No, or (switch) Pasaport No + searchable Uyruk list.
 * Values live in the parent's picked state (memory only, never persisted).
 */
export function IdentityFields({ value, onChange, duplicate, a11yPrefix }: {
  value: IdentityInput; onChange: (patch: Partial<IdentityInput>) => void; duplicate: boolean;
  /** Optional screen reader prefix ("2. yolcu" or a passenger name) so several cards are told apart. */
  a11yPrefix?: string;
}) {
  const { t: tx } = useT();
  const a11y = (label: string) => (a11yPrefix ? tx('{prefix} {label}', { prefix: a11yPrefix, label: tx(label) }) : tx(label));
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const [query, setQuery] = useState('');
  const passport = value.identityType === 'PASSPORT';
  const error = value.identityNumber.trim() ? identityError(value) : null;
  const options = passport && !value.nationality ? filterNationalities(query, tx).slice(0, 6) : [];
  const chosenName = value.nationality ? nationalityName(value.nationality) : null;
  const chosen = chosenName ? tx(chosenName) : null;

  return (
    <View style={s.wrap}>
      {passport ? (
        <>
          <Field label={tx('Pasaport No')} accessibilityLabel={a11y('Pasaport No')} value={value.identityNumber} autoCapitalize="characters" autoCorrect={false} maxLength={20}
            onChangeText={(t) => onChange({ identityNumber: t })} />
          {chosen ? (
            <Pressable accessibilityRole="button" accessibilityLabel={tx('Uyruk {name}, değiştir', { name: chosen })} style={s.option}
              onPress={() => { setQuery(''); onChange({ nationality: '' }); }}>
              <Text style={s.optionText}>{tx('Uyruk: {name}', { name: chosen })}</Text>
            </Pressable>
          ) : (
            <>
              <Field label={tx('Uyruk')} accessibilityLabel={a11y('Uyruk')} placeholder={tx('Ülke ara')} value={query} onChangeText={setQuery} autoCorrect={false} />
              {options.map((n) => (
                <Pressable key={n.code} accessibilityRole="button" accessibilityLabel={tx('Uyruk {name}', { name: tx(n.name) })} style={s.option}
                  onPress={() => onChange({ nationality: n.code })}>
                  <Text style={s.optionText}>{tx(n.name)}</Text>
                </Pressable>
              ))}
              {options.length === 0 ? <Text style={s.hint}>{tx('Eşleşen ülke yok.')}</Text> : null}
            </>
          )}
        </>
      ) : (
        <Field label={tx('T.C. Kimlik No')} accessibilityLabel={a11y('T.C. Kimlik No')} value={value.identityNumber} keyboardType="number-pad" maxLength={11} autoCorrect={false}
          onChangeText={(t) => onChange({ identityNumber: t.replace(/\D/g, '') })} />
      )}
      <View style={s.switchRow}>
        <Text style={s.switchLabel}>{tx('T.C. vatandaşı değilim')}</Text>
        <Switch value={passport} accessibilityLabel={a11y('T.C. vatandaşı değilim')} accessibilityRole="switch"
          trackColor={{ true: color.primary }}
          onValueChange={(on) => { setQuery(''); onChange({ identityType: on ? 'PASSPORT' : 'TCKN', identityNumber: '', nationality: '' }); }} />
      </View>
      <FieldError message={error ? tx(error) : null} />
      <FieldError message={duplicate ? tx('Aynı kimlik bilgisi başka bir yolcuda var.') : null} />
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  wrap: { gap: space.sm },
  switchRow: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  switchLabel: { ...type.bodyMd, color: color.onSurface, flex: 1 },
  option: { minHeight: MIN_TOUCH, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest, paddingHorizontal: space.md, justifyContent: 'center' },
  optionText: { ...type.labelLg, color: color.onSurface },
  hint: { ...type.labelSm, color: color.onSurfaceVariant },
  error: { ...type.bodyMd, color: color.error },
});

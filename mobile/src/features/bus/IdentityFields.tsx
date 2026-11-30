import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Field } from '@/components/ui';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { filterNationalities, identityError, nationalityName, type IdentityInput } from '@/features/bus/identity';

/**
 * Identity inputs of one passenger card: T.C. Kimlik No, or (switch) Pasaport No + searchable Uyruk list.
 * Values live in the parent's picked state (memory only, never persisted).
 */
export function IdentityFields({ value, onChange, duplicate, a11yPrefix }: {
  value: IdentityInput; onChange: (patch: Partial<IdentityInput>) => void; duplicate: boolean;
  /** Optional screen reader prefix ("2. yolcu" or a passenger name) so several cards are told apart. */
  a11yPrefix?: string;
}) {
  const a11y = (label: string) => (a11yPrefix ? `${a11yPrefix} ${label}` : label);
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const [query, setQuery] = useState('');
  const passport = value.identityType === 'PASSPORT';
  const error = value.identityNumber.trim() ? identityError(value) : null;
  const options = passport && !value.nationality ? filterNationalities(query).slice(0, 6) : [];
  const chosen = value.nationality ? nationalityName(value.nationality) : null;

  return (
    <View style={s.wrap}>
      {passport ? (
        <>
          <Field label="Pasaport No" accessibilityLabel={a11y('Pasaport No')} value={value.identityNumber} autoCapitalize="characters" autoCorrect={false} maxLength={20}
            onChangeText={(t) => onChange({ identityNumber: t })} />
          {chosen ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Uyruk ${chosen}, değiştir`} style={s.option}
              onPress={() => { setQuery(''); onChange({ nationality: '' }); }}>
              <Text style={s.optionText}>{`Uyruk: ${chosen}`}</Text>
            </Pressable>
          ) : (
            <>
              <Field label="Uyruk" accessibilityLabel={a11y('Uyruk')} placeholder="Ülke ara" value={query} onChangeText={setQuery} autoCorrect={false} />
              {options.map((n) => (
                <Pressable key={n.code} accessibilityRole="button" accessibilityLabel={`Uyruk ${n.name}`} style={s.option}
                  onPress={() => onChange({ nationality: n.code })}>
                  <Text style={s.optionText}>{n.name}</Text>
                </Pressable>
              ))}
              {options.length === 0 ? <Text style={s.hint}>Eşleşen ülke yok.</Text> : null}
            </>
          )}
        </>
      ) : (
        <Field label="T.C. Kimlik No" accessibilityLabel={a11y('T.C. Kimlik No')} value={value.identityNumber} keyboardType="number-pad" maxLength={11} autoCorrect={false}
          onChangeText={(t) => onChange({ identityNumber: t.replace(/\D/g, '') })} />
      )}
      <View style={s.switchRow}>
        <Text style={s.switchLabel}>T.C. vatandaşı değilim</Text>
        <Switch value={passport} accessibilityLabel={a11y('T.C. vatandaşı değilim')} accessibilityRole="switch"
          trackColor={{ true: color.primary }}
          onValueChange={(on) => { setQuery(''); onChange({ identityType: on ? 'PASSPORT' : 'TCKN', identityNumber: '', nationality: '' }); }} />
      </View>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      {duplicate ? <Text accessibilityRole="alert" style={s.error}>Aynı kimlik bilgisi başka bir yolcuda var.</Text> : null}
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

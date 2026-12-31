import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { Button, ErrorBanner, Field, FieldError, FieldHint } from '@/components/ui';
import { NATIONALITIES } from '@/features/bus/identity';
import { istanbulTodayIso } from '@/features/dates';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import {
  isoToTrDate, trDateToIso, travellerFormErrors, type Traveller, type TravellerGender, type TravellerIdentityType, type TravellerInput,
} from './helpers';

const COUNTRIES = [{ code: 'TR', name: 'Türkiye' }, ...NATIONALITIES];
const countryName = (code: string) => COUNTRIES.find((c) => c.code === code.toUpperCase())?.name ?? code.toUpperCase();
const fold = (s: string) => s.trim().toLocaleLowerCase('tr-TR');

function Segment<K extends string>({ label, options, value, onChange }: {
  label: string; options: { key: K; label: string }[]; value: K | null; onChange: (k: K | null) => void;
}) {
  const s = useStyles(makeStyles);
  return (
    <View style={s.group}>
      <Text style={s.label}>{label}</Text>
      <View style={s.segment} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const on = o.key === value;
          return (
            <Pressable key={o.key} accessibilityRole="radio" accessibilityLabel={`${label}, ${o.label}`} accessibilityState={{ checked: on, selected: on }}
              onPress={() => onChange(on ? null : o.key)} style={[s.segItem, on && s.segOn]}>
              <Text style={[s.segText, on && s.segTextOn]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Add / edit form of one saved traveller (formal Turkish, theme tokens). Dates are typed as GG.AA.YYYY. The identity
 * is optional: T.C. kimlik numarası, or a passport with the issuing country and expiry date.
 */
export function TravellerForm({ initial, busy, error, onSubmit, onCancel }: {
  initial: Traveller | null; busy: boolean; error: string | null;
  onSubmit: (input: TravellerInput) => void; onCancel: () => void;
}) {
  const s = useStyles(makeStyles);
  const { t: tx } = useT();
  const tm = (m: string | undefined) => (m ? tx(m) : m);
  const [first, setFirst] = useState(initial?.firstName ?? '');
  const [last, setLast] = useState(initial?.lastName ?? '');
  const [gender, setGender] = useState<TravellerGender | null>(initial?.gender ?? null);
  const [birth, setBirth] = useState(isoToTrDate(initial?.birthDate));
  const [idType, setIdType] = useState<TravellerIdentityType | null>(initial?.identityType ?? null);
  const [idNumber, setIdNumber] = useState(initial?.identityNumber ?? '');
  const [country, setCountry] = useState(initial?.passportCountry ?? '');
  const [query, setQuery] = useState('');
  const [expiry, setExpiry] = useState(isoToTrDate(initial?.passportExpiry));
  const [tried, setTried] = useState(false);

  const input: TravellerInput = {
    firstName: first.trim(), lastName: last.trim(), gender,
    birthDate: birth.trim() ? (trDateToIso(birth) ?? 'invalid') : null,
    identityType: idType && idNumber.trim() ? idType : null,
    identityNumber: idType && idNumber.trim() ? (idType === 'PASSPORT' ? idNumber.replace(/\s+/g, '').toUpperCase() : idNumber.trim()) : null,
    nationality: idType === 'PASSPORT' && idNumber.trim() ? (country || 'TR') : (initial?.nationality ?? 'TR'),
    passportCountry: idType === 'PASSPORT' && idNumber.trim() ? country : null,
    passportExpiry: idType === 'PASSPORT' && idNumber.trim() ? (trDateToIso(expiry) ?? (expiry.trim() ? 'invalid' : null)) : null,
  };
  const errors = travellerFormErrors(input, istanbulTodayIso());
  const shown = tried ? errors : {};
  const options = idType === 'PASSPORT' && !country
    ? COUNTRIES.filter((c) => !query.trim() || fold(c.name).includes(fold(query)) || fold(tx(c.name)).includes(fold(query)) || c.code.toLowerCase() === fold(query)).slice(0, 6) : [];

  function submit() {
    setTried(true);
    if (Object.keys(errors).length > 0) return;
    onSubmit(input);
  }

  return (
    <View style={s.form}>
      <Field label={tx('Ad')} value={first} onChangeText={setFirst} autoCapitalize="words" maxLength={80} autoComplete="off" />
      <FieldError message={tm(shown.firstName)} />
      <Field label={tx('Soyad')} value={last} onChangeText={setLast} autoCapitalize="words" maxLength={80} autoComplete="off" />
      <FieldError message={tm(shown.lastName)} />
      <FieldHint>{tx('Ad ve soyadı kimlikte yazdığı gibi girin.')}</FieldHint>
      <Segment label={tx('Cinsiyet')} value={gender} onChange={setGender}
        options={[{ key: 'FEMALE', label: tx('Kadın') }, { key: 'MALE', label: tx('Erkek') }]} />
      <Field label={tx('Doğum tarihi (GG.AA.YYYY)')} value={birth} onChangeText={setBirth} keyboardType="numbers-and-punctuation" maxLength={10} placeholder="01.05.1990" />
      <FieldError message={tm(shown.birthDate)} />
      <Segment label={tx('Kimlik')} value={idType} onChange={(k) => { setIdType(k); setIdNumber(''); setCountry(''); setQuery(''); setExpiry(''); }}
        options={[{ key: 'TCKN', label: tx('T.C. kimlik numarası') }, { key: 'PASSPORT', label: tx('Pasaport') }]} />
      {idType === 'TCKN' ? (
        <Field label={tx('T.C. Kimlik No')} value={idNumber} keyboardType="number-pad" maxLength={11} autoCorrect={false}
          onChangeText={(t) => setIdNumber(t.replace(/\D/g, ''))} />
      ) : null}
      {idType === 'PASSPORT' ? (
        <>
          <Field label={tx('Pasaport No')} value={idNumber} autoCapitalize="characters" autoCorrect={false} maxLength={30} onChangeText={setIdNumber} />
          {country ? (
            <Pressable accessibilityRole="button" accessibilityLabel={tx('Pasaportu veren ülke {country}, değiştir', { country: tx(countryName(country)) })} style={s.option}
              onPress={() => { setCountry(''); setQuery(''); }}>
              <Text style={s.optionText}>{tx('Pasaportu veren ülke: {country}', { country: tx(countryName(country)) })}</Text>
            </Pressable>
          ) : (
            <>
              <Field label={tx('Pasaportu veren ülke')} placeholder={tx('Ülke ara')} value={query} onChangeText={setQuery} autoCorrect={false} />
              {options.map((c) => (
                <Pressable key={c.code} accessibilityRole="button" accessibilityLabel={tx('Ülke {name}', { name: tx(c.name) })} style={s.option} onPress={() => setCountry(c.code)}>
                  <Text style={s.optionText}>{tx(c.name)}</Text>
                </Pressable>
              ))}
            </>
          )}
          <FieldError message={tm(shown.passportCountry)} />
          <Field label={tx('Geçerlilik tarihi (GG.AA.YYYY)')} value={expiry} onChangeText={setExpiry} keyboardType="numbers-and-punctuation" maxLength={10} />
          <FieldError message={tm(shown.passportExpiry)} />
        </>
      ) : null}
      <FieldError message={tm(shown.identityNumber)} />
      <ErrorBanner message={error} />
      <View style={s.actions}>
        <View style={s.flex}><Button title={tx('Vazgeç')} kind="secondary" onPress={onCancel} disabled={busy} /></View>
        <View style={s.flex}><Button title={tx('Kaydet')} onPress={submit} loading={busy} /></View>
      </View>
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  form: { gap: space.sm },
  group: { gap: space.xs },
  label: { ...type.labelLg, color: color.onSurfaceVariant },
  segment: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  segItem: {
    minHeight: MIN_TOUCH, paddingHorizontal: space.lg, justifyContent: 'center', borderRadius: radius.full,
    borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest,
  },
  segOn: { backgroundColor: color.primaryContainer, borderColor: color.primary },
  segText: { ...type.labelLg, color: color.onSurface },
  segTextOn: { color: color.onPrimaryContainer },
  option: { minHeight: MIN_TOUCH, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest, paddingHorizontal: space.md, justifyContent: 'center' },
  optionText: { ...type.labelLg, color: color.onSurface },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  flex: { flex: 1 },
});

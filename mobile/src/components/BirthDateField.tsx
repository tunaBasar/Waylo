/**
 * i3 (01.01.2027): a birth date typed as GG.AA.YYYY (dots come by themselves), no year list to scroll. Twin of the
 * web DateField kind="birth". onChange gets the ISO day, '' when empty, 'invalid' while not a real day.
 */
import { useState } from 'react';
import { Field, FieldError } from '@/components/ui';
import { useT } from '@/i18n/LanguageContext';
import { birthSeparator, birthTextToIso, birthTypedError, dotBirthText, isoToBirthText } from '@/features/birthTyping';

export function BirthDateField({ label, value, onChange, accessibilityLabel }: { label: string; value: string | null | undefined; onChange: (iso: string) => void; accessibilityLabel?: string }) {
  const { t } = useT();
  const sep = birthSeparator(t);
  const [text, setText] = useState(isoToBirthText(value, sep));
  const [left, setLeft] = useState(false);
  // a new value from outside replaces the text; what is being typed stays (adjusting state in render, no effect)
  const [seenValue, setSeenValue] = useState(value);
  if (seenValue !== value) {
    setSeenValue(value);
    if (value && value !== 'invalid' && (birthTextToIso(text) ?? '') !== value) setText(isoToBirthText(value, sep));
  }
  const err = left ? birthTypedError(text) : null;
  return (
    <>
    <Field label={t('{label} (GG.AA.YYYY)', { label })} accessibilityLabel={accessibilityLabel ?? label} value={text} placeholder={`01${sep}05${sep}1990`}
      keyboardType="number-pad" maxLength={10}
      onBlur={() => setLeft(true)}
      onChangeText={(raw) => { const next = dotBirthText(raw, sep); setText(next); onChange(next.trim() ? (birthTextToIso(next) ?? 'invalid') : ''); }} />
    <FieldError message={err ? t(err) : null} />
    </>
  );
}

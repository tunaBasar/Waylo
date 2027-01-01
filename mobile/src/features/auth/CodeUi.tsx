import { useEffect, useRef, useState } from 'react';
import { Text, View, type ReturnKeyTypeOptions } from 'react-native';
import { Button, Field, type FieldRef } from '@/components/ui';
import { useT } from '@/i18n/LanguageContext';
import { errorText } from '@/i18n/error-text';
import { normalizeCode, RESEND_COOLDOWN_SECONDS, resendLabel } from '@/features/auth/code';

/** D72: one numeric field for the 6-digit code; iOS/Android offer the code from the mail or SMS bar. */
export function CodeField({ value, onChange, label, onSubmit, returnKeyType, clearOn }: {
  value: string; onChange: (v: string) => void; label?: string;
  /** Done key of the keyboard (12.7); the screen passes its own disabled rule. */
  onSubmit?: () => void; returnKeyType?: ReturnKeyTypeOptions;
  /** D144 5: a new value (a counter of failed tries) empties the field and puts the cursor back in it. */
  clearOn?: number;
}) {
  const { t, lang } = useT();
  const ref = useRef<FieldRef>(null);
  const changeRef = useRef(onChange);
  useEffect(() => { changeRef.current = onChange; });
  useEffect(() => {
    if (!clearOn) return;
    changeRef.current('');
    ref.current?.focus();
  }, [clearOn]);
  return (
    <Field ref={ref} label={label ?? t('Doğrulama kodu')} value={value} onChangeText={(v) => onChange(normalizeCode(v))}
      keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={7}
      placeholder="123456" returnKeyType={returnKeyType ?? (onSubmit ? 'done' : undefined)} onSubmitEditing={onSubmit} />
  );
}

/** "Kodu tekrar gönder" with a 60 s countdown; a code was just sent when the screen opens. */
export function ResendCodeButton({ send, onError, onSent }: { send: () => Promise<void>; onError: (m: string) => void; onSent?: () => void }) {
  const { t, lang } = useT();
  const [left, setLeft] = useState(RESEND_COOLDOWN_SECONDS);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  async function press() {
    setBusy(true);
    setSent(false);
    try { await send(); setLeft(RESEND_COOLDOWN_SECONDS); setSent(true); onSent?.(); }
    catch (e) { onError(errorText(e, t, lang, 'Gönderilemedi')); }
    finally { setBusy(false); }
  }
  // z6: the resend says so itself, the screen clears its old error in onSent
  return (
    <View style={{ gap: 4 }}>
      <Button kind="secondary" title={resendLabel(left, t)} onPress={press} disabled={busy || left > 0} />
      {sent ? <Text accessibilityRole="alert" testID="code-resent">{t('Yeni kod gönderildi.')}</Text> : null}
    </View>
  );
}

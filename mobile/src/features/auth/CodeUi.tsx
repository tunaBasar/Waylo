import { useEffect, useState } from 'react';
import type { ReturnKeyTypeOptions } from 'react-native';
import { Button, Field } from '@/components/ui';
import { useT } from '@/i18n/LanguageContext';
import { normalizeCode, RESEND_COOLDOWN_SECONDS, resendLabel } from '@/features/auth/code';

/** D72: one numeric field for the 6-digit code; iOS/Android offer the code from the mail or SMS bar. */
export function CodeField({ value, onChange, label, onSubmit, returnKeyType }: {
  value: string; onChange: (v: string) => void; label?: string;
  /** Done key of the keyboard (12.7); the screen passes its own disabled rule. */
  onSubmit?: () => void; returnKeyType?: ReturnKeyTypeOptions;
}) {
  const { t } = useT();
  return (
    <Field label={label ?? t('Doğrulama kodu')} value={value} onChangeText={(v) => onChange(normalizeCode(v))}
      keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={7}
      placeholder="123456" returnKeyType={returnKeyType ?? (onSubmit ? 'done' : undefined)} onSubmitEditing={onSubmit} />
  );
}

/** "Kodu tekrar gönder" with a 60 s countdown; a code was just sent when the screen opens. */
export function ResendCodeButton({ send, onError, onSent }: { send: () => Promise<void>; onError: (m: string) => void; onSent?: () => void }) {
  const { t } = useT();
  const [left, setLeft] = useState(RESEND_COOLDOWN_SECONDS);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  async function press() {
    setBusy(true);
    try { await send(); setLeft(RESEND_COOLDOWN_SECONDS); onSent?.(); }
    catch (e) { onError(e instanceof Error ? e.message : t('Gönderilemedi')); }
    finally { setBusy(false); }
  }
  return <Button kind="secondary" title={resendLabel(left, t)} onPress={press} disabled={busy || left > 0} />;
}

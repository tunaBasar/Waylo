import { useEffect, useState } from 'react';
import type { ReturnKeyTypeOptions } from 'react-native';
import { Button, Field } from '@/components/ui';
import { normalizeCode, RESEND_COOLDOWN_SECONDS, resendLabel } from '@/features/auth/code';

/** D72: one numeric field for the 6-digit code; iOS/Android offer the code from the mail or SMS bar. */
export function CodeField({ value, onChange, label = 'Doğrulama kodu', onSubmit, returnKeyType }: {
  value: string; onChange: (v: string) => void; label?: string;
  /** Done key of the keyboard (12.7); the screen passes its own disabled rule. */
  onSubmit?: () => void; returnKeyType?: ReturnKeyTypeOptions;
}) {
  return (
    <Field label={label} value={value} onChangeText={(t) => onChange(normalizeCode(t))}
      keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={7}
      placeholder="123456" returnKeyType={returnKeyType ?? (onSubmit ? 'done' : undefined)} onSubmitEditing={onSubmit} />
  );
}

/** "Kodu tekrar gönder" with a 60 s countdown; a code was just sent when the screen opens. */
export function ResendCodeButton({ send, onError, onSent }: { send: () => Promise<void>; onError: (m: string) => void; onSent?: () => void }) {
  const [left, setLeft] = useState(RESEND_COOLDOWN_SECONDS);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  async function press() {
    setBusy(true);
    try { await send(); setLeft(RESEND_COOLDOWN_SECONDS); onSent?.(); }
    catch (e) { onError(e instanceof Error ? e.message : 'Gönderilemedi'); }
    finally { setBusy(false); }
  }
  return <Button kind="secondary" title={resendLabel(left)} onPress={press} disabled={busy || left > 0} />;
}

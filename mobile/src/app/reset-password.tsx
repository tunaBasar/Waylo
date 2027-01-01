import { useRef, useState } from 'react';
import type { TFn } from '@/i18n/i18n';
import { DONE_KEY, NEXT_KEY, submitOnDone } from '@/features/auth/keyboard';
import { useLocalSearchParams } from 'expo-router';
import { Button, ErrorBanner, Field, type FieldRef } from '@/components/ui';
import { AuthShell, Hint, SuccessNote } from '@/features/account/AccountUi';
import { useAuth } from '@/features/auth/AuthContext';
import { isCompleteCode } from '@/features/auth/code';
import { CodeField, ResendCodeButton } from '@/features/auth/CodeUi';
import { useT } from '@/i18n/LanguageContext';
import { errorText } from '@/i18n/error-text';

// Same rule and wording as the web reset page.
const passwordHint = (t: TFn) => t('Şifre 10-128 karakter olmalı, en az bir harf ve bir rakam içermeli ve e-posta ile aynı olmamalı');
const isStrong = (p: string, email: string) => p.length >= 10 && p.length <= 128 && /\p{L}/u.test(p) && /\p{N}/u.test(p)
  && p.toLowerCase() !== email.trim().toLowerCase();

/** D72: "Şifremi unuttum" opens /reset-password?email=...; the e-mailed code and the new password go on one screen. */
export default function ResetPassword() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  const { resetPassword, forgotPassword } = useAuth();
  const { t, lang } = useT();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const passwordRef = useRef<FieldRef>(null);
  const confirmRef = useRef<FieldRef>(null);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [codeFailed, setCodeFailed] = useState(0);
  const [error, setError] = useState<string | null>(email ? null : t('E-posta adresi bulunamadı. Şifremi unuttum ekranından tekrar deneyin.'));
  const [done, setDone] = useState(false);

  async function submit() {
    setError(null);
    if (!email) { setError(t('E-posta adresi bulunamadı. Şifremi unuttum ekranından tekrar deneyin.')); return; }
    if (password !== confirm) { setError(t('Şifreler uyuşmuyor')); return; }
    if (!isStrong(password, email)) { setError(passwordHint(t)); return; }
    setBusy(true);
    try { await resetPassword(email, code, password); setDone(true); }
    catch (e) { setError(errorText(e, t, lang, 'Şifre sıfırlanamadı')); setCodeFailed(n => n + 1); }
    finally { setBusy(false); }
  }

  return (
      <AuthShell title={t('Yeni şifre belirle')}>
      <ErrorBanner message={error} />
      {done ? (
        <SuccessNote text={t('Şifreniz güncellendi. Yeni şifrenizle giriş yapabilirsiniz.')} />
      ) : email ? (
        <>
          <Hint>{t('{email} adresine gelen 6 haneli kodu ve yeni şifrenizi girin. Kod 15 dakika geçerli.', { email })}</Hint>
          <CodeField label={t('Sıfırlama kodu')} value={code} onChange={setCode} clearOn={codeFailed} returnKeyType={NEXT_KEY} onSubmit={() => passwordRef.current?.focus()} />
          <ResendCodeButton send={() => forgotPassword(email)} onError={setError} onSent={() => setError(null)} />
          <Hint>{passwordHint(t)}</Hint>
          <Field ref={passwordRef} label={t('Yeni şifre')} value={password} onChangeText={setPassword} secureTextEntry
            returnKeyType={NEXT_KEY} submitBehavior="submit" onSubmitEditing={() => confirmRef.current?.focus()} />
          <Field ref={confirmRef} label={t('Yeni şifre (tekrar)')} value={confirm} onChangeText={setConfirm} secureTextEntry
            returnKeyType={DONE_KEY} onSubmitEditing={submitOnDone(!busy && isCompleteCode(code) && !!password && !!confirm, submit)} />
          <Button title={busy ? t('Kaydediliyor...') : t('Şifreyi güncelle')} onPress={submit} disabled={busy || !isCompleteCode(code) || !password || !confirm} />
        </>
      ) : null}
      </AuthShell>
  );
}

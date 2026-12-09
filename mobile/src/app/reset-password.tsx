import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Button, ErrorBanner, Field } from '@/components/ui';
import { AuthShell, Hint, SuccessNote } from '@/features/account/AccountUi';
import { useAuth } from '@/features/auth/AuthContext';
import { isCompleteCode } from '@/features/auth/code';
import { CodeField, ResendCodeButton } from '@/features/auth/CodeUi';

// Same rule and wording as the web reset page.
const PASSWORD_HINT = 'Şifre 10-128 karakter olmalı, en az bir harf ve bir rakam içermeli ve e-posta ile aynı olmamalı';
const isStrong = (p: string, email: string) => p.length >= 10 && p.length <= 128 && /\p{L}/u.test(p) && /\p{N}/u.test(p)
  && p.toLowerCase() !== email.trim().toLowerCase();

/** D72: "Şifremi unuttum" opens /reset-password?email=...; the e-mailed code and the new password go on one screen. */
export default function ResetPassword() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  const { resetPassword, forgotPassword } = useAuth();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(email ? null : 'E-posta adresi bulunamadı. Şifremi unuttum ekranından tekrar deneyin.');
  const [done, setDone] = useState(false);

  async function submit() {
    setError(null);
    if (!email) { setError('E-posta adresi bulunamadı. Şifremi unuttum ekranından tekrar deneyin.'); return; }
    if (password !== confirm) { setError('Şifreler uyuşmuyor'); return; }
    if (!isStrong(password, email)) { setError(PASSWORD_HINT); return; }
    setBusy(true);
    try { await resetPassword(email, code, password); setDone(true); }
    catch (e) { setError(e instanceof Error ? e.message : 'Şifre sıfırlanamadı'); }
    finally { setBusy(false); }
  }

  return (
      <AuthShell title="Yeni şifre belirle">
      <ErrorBanner message={error} />
      {done ? (
        <SuccessNote text="Şifreniz güncellendi. Yeni şifrenizle giriş yapabilirsiniz." />
      ) : email ? (
        <>
          <Hint>{`${email} adresine gelen 6 haneli kodu ve yeni şifrenizi girin. Kod 15 dakika geçerli.`}</Hint>
          <CodeField label="Sıfırlama kodu" value={code} onChange={setCode} />
          <ResendCodeButton send={() => forgotPassword(email)} onError={setError} />
          <Hint>{PASSWORD_HINT}</Hint>
          <Field label="Yeni şifre" value={password} onChangeText={setPassword} secureTextEntry />
          <Field label="Yeni şifre (tekrar)" value={confirm} onChangeText={setConfirm} secureTextEntry />
          <Button title={busy ? 'Kaydediliyor...' : 'Şifreyi güncelle'} onPress={submit} disabled={busy || !isCompleteCode(code) || !password || !confirm} />
        </>
      ) : null}
      </AuthShell>
  );
}

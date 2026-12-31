import { useRef, useState } from 'react';
import { DONE_KEY, NEXT_KEY, submitOnDone } from '@/features/auth/keyboard';
import { Link, useRouter } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';
import { loginExit } from '@/features/auth/gate';
import { ApiError } from '@/api';
import { CODE_RESEND_TOO_SOON, EMAIL_NOT_VERIFIED, verifyHref } from '@/features/auth/code';
import { Button, ErrorBanner, Field, type FieldRef } from '@/components/ui';
import { AuthShell, Hint, LinkText } from '@/features/account/AccountUi';
import { GOOGLE_BUTTON_TEXT, GOOGLE_FAILED_MESSAGE, GOOGLE_UNAVAILABLE_MESSAGE, googleAndroidClientId, googleButtonVisible, requestGoogleIdToken } from '@/features/auth/google';

export default function Login() {
  const { login, loginWithGoogle, resendVerification } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const passwordRef = useRef<FieldRef>(null);
  const canSubmit = !busy && !!email && !!password;

  /** D72: an unverified account gets a fresh code and the same code screen as after sign-up. */
  async function enterCode() {
    const to = email.trim();
    try { await resendVerification(to); }
    catch (e) {
      if (!(e instanceof ApiError && e.code === CODE_RESEND_TOO_SOON)) { setError(e instanceof Error ? e.message : 'Gönderilemedi'); return; }
    }
    router.push(verifyHref(to) as never);
  }

  /** Android only, and only when EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID is set (prepared, hidden otherwise). */
  async function google() {
    setBusy(true); setError(null); setUnverified(false);
    try {
      const idToken = await requestGoogleIdToken();
      if (!idToken) { setError(GOOGLE_UNAVAILABLE_MESSAGE); return; }
      const exit = loginExit(router.canGoBack());
      await loginWithGoogle(idToken, () => {
        if (exit.kind === 'dismissAll') router.dismissAll();
        else router.replace(exit.href);
      });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : GOOGLE_FAILED_MESSAGE);
    } finally { setBusy(false); }
  }

  async function submit() {
    setBusy(true); setError(null); setUnverified(false);
    // Leave the auth screens while they are still allowed; the guard flip afterwards then evicts nothing.
    const leave = () => {
      const exit = loginExit(router.canGoBack());
      if (exit.kind === 'dismissAll') router.dismissAll();
      else router.replace(exit.href);
    };
    try { await login(email.trim(), password, leave); }
    catch (e) {
      setError(e instanceof Error ? e.message : 'Giriş başarısız');
      setUnverified(e instanceof ApiError && e.code === EMAIL_NOT_VERIFIED);
    }
    finally { setBusy(false); }
  }
  return (
      <AuthShell title="Waylo'ya giriş">
      <Hint>Otel, uçuş ve araç kiralama tek yerde</Hint>
      <ErrorBanner message={error} />
      {unverified ? <Button kind="secondary" title="Doğrulama kodu gönder ve kodu gir" onPress={() => { void enterCode(); }} /> : null}
      <Field label="E-posta" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email"
        returnKeyType={NEXT_KEY} submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} />
      <Field ref={passwordRef} label="Şifre" value={password} onChangeText={setPassword} secureTextEntry
        returnKeyType={DONE_KEY} onSubmitEditing={submitOnDone(canSubmit, submit)} />
      <Button title={busy ? 'Giriş yapılıyor...' : 'Giriş yap'} onPress={submit} disabled={!canSubmit} />
      {googleButtonVisible(googleAndroidClientId()) ? <Button kind="secondary" title={GOOGLE_BUTTON_TEXT} onPress={() => { void google(); }} disabled={busy} /> : null}
      <Link href="/(auth)/register" accessibilityRole="link" accessibilityLabel="Hesabınız yok mu? Kayıt olun"><LinkText>Hesabınız yok mu? Kayıt olun</LinkText></Link>
      <Link href="/(auth)/forgot" accessibilityRole="link" accessibilityLabel="Şifremi unuttum"><LinkText>Şifremi unuttum</LinkText></Link>
      </AuthShell>
  );
}

import { useRef, useState } from 'react';
import { announceLegalMissing } from '@/features/legal/payGate';
import { loginGap } from '@/features/auth/formGate';
import { DONE_KEY, NEXT_KEY } from '@/features/auth/keyboard';
import { useT } from '@/i18n/LanguageContext';
import { errorText } from '@/i18n/error-text';
import { Link, useRouter } from 'expo-router';
import { MIN_TOUCH } from '@/theme/theme';

import { useAuth } from '@/features/auth/AuthContext';
import { loginExit } from '@/features/auth/gate';
import { ApiError } from '@/api';
import { CODE_RESEND_TOO_SOON, EMAIL_NOT_VERIFIED, verifyHref } from '@/features/auth/code';
import { Button, ErrorBanner, Field, type FieldRef } from '@/components/ui';
import { AuthShell, Hint, LinkText } from '@/features/account/AccountUi';
import { GOOGLE_BUTTON_TEXT, GOOGLE_FAILED_MESSAGE, GOOGLE_UNAVAILABLE_MESSAGE, googleAndroidClientId, googleButtonVisible, requestGoogleIdToken } from '@/features/auth/google';

/** 44 px tap target for the two text links (a11y sweep). */
const LINK_TARGET = { minHeight: MIN_TOUCH, justifyContent: 'center' as const, alignSelf: 'flex-start' as const };

export default function Login() {
  const { login, loginWithGoogle, resendVerification } = useAuth();
  const { t, lang } = useT();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const emailRef = useRef<FieldRef>(null);
  const passwordRef = useRef<FieldRef>(null);
  const canSubmit = !busy && !!email && !!password;

  /** D72: an unverified account gets a fresh code and the same code screen as after sign-up. */
  async function enterCode() {
    const to = email.trim();
    try { await resendVerification(to); }
    catch (e) {
      if (!(e instanceof ApiError && e.code === CODE_RESEND_TOO_SOON)) { setError(errorText(e, t, lang, 'Gönderilemedi')); return; }
    }
    router.push(verifyHref(to) as never);
  }

  /** Android only, and only when EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID is set (prepared, hidden otherwise). */
  async function google() {
    setBusy(true); setError(null); setUnverified(false);
    try {
      const idToken = await requestGoogleIdToken();
      if (!idToken) { setError(t(GOOGLE_UNAVAILABLE_MESSAGE)); return; }
      const exit = loginExit(router.canGoBack());
      await loginWithGoogle(idToken, () => {
        if (exit.kind === 'dismissAll') router.dismissAll();
        else router.replace(exit.href);
      });
    } catch (e) {
      setError(errorText(e, t, lang, GOOGLE_FAILED_MESSAGE));
    } finally { setBusy(false); }
  }

  async function submit() {
    if (busy) return;
    // dead buttons: pressable; names the first empty field, focuses it and announces it
    const gap = loginGap({ email, password });
    if (gap) { const text = t(gap.text); setError(text); announceLegalMissing(text); (gap.field === 'email' ? emailRef : passwordRef).current?.focus(); return; }
    setBusy(true); setError(null); setUnverified(false);
    // Leave the auth screens while they are still allowed; the guard flip afterwards then evicts nothing.
    const leave = () => {
      const exit = loginExit(router.canGoBack());
      if (exit.kind === 'dismissAll') router.dismissAll();
      else router.replace(exit.href);
    };
    try { await login(email.trim(), password, leave); }
    catch (e) {
      setError(errorText(e, t, lang, 'Giriş başarısız'));
      setUnverified(e instanceof ApiError && e.code === EMAIL_NOT_VERIFIED);
    }
    finally { setBusy(false); }
  }
  return (
      <AuthShell title={t("Waylo'ya giriş")}>
      <Hint>{t('Otel, uçuş ve araç kiralama tek yerde')}</Hint>
      <ErrorBanner message={error} />
      <Field ref={emailRef} label={t('E-posta')} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email"
        returnKeyType={NEXT_KEY} submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} />
      <Field ref={passwordRef} label={t('Şifre')} value={password} onChangeText={setPassword} secureTextEntry
        returnKeyType={DONE_KEY} onSubmitEditing={() => { if (canSubmit) void submit(); }} />
      <Button title={busy ? t('Giriş yapılıyor...') : t('Giriş yap')} onPress={submit} disabled={busy} />
      {/* i5: after the fields, not before the e-mail */}
      {unverified ? <Button kind="secondary" title={t('Doğrulama kodu gönder ve kodu gir')} onPress={() => { void enterCode(); }} /> : null}
      {googleButtonVisible(googleAndroidClientId()) ? <Button kind="secondary" title={t(GOOGLE_BUTTON_TEXT)} onPress={() => { void google(); }} disabled={busy} /> : null}
      <Link href="/(auth)/register" style={LINK_TARGET} accessibilityRole="link" accessibilityLabel={t('Hesabınız yok mu? Kayıt olun')}><LinkText>{t('Hesabınız yok mu? Kayıt olun')}</LinkText></Link>
      <Link href="/(auth)/forgot" style={LINK_TARGET} accessibilityRole="link" accessibilityLabel={t('Şifremi unuttum')}><LinkText>{t('Şifremi unuttum')}</LinkText></Link>
      </AuthShell>
  );
}

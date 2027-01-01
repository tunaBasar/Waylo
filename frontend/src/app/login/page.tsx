'use client';

import { Suspense, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { cooldownSeconds, isEmailNotVerified, verifyPath } from '@/lib/email-verification';
import PhotoBackground from '@/components/PhotoBackground';
import LoginMessage from './LoginMessage';
import { KeepNextLink } from '@/components/KeepNextLink';
import { GoogleSignInButton } from '@/components/GoogleSignInButton';
import { GOOGLE_FAILED_MESSAGE, googleButtonVisible } from '@/lib/google-signin';
import { FormError, useFormError } from '@/lib/form-errors';
import { useT } from '@/lib/i18n-context';
import { errorText } from '@/lib/error-text';
import { firstInvalid } from '@/lib/native-validity';

export default function LoginPage() {
  const { t, lang } = useT();
  const { login, resendVerification, loginWithGoogle } = useAuth();
  const router = useRouter();
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { error, attempt, setError } = useFormError();
  const [loading, setLoading] = useState(false);
  const [unverified, setUnverified] = useState(false);
  const [resendInfo, setResendInfo] = useState('');
  // D144 5: after an address change the sign-in page gets the new address (?email=), over what the browser remembers
  useEffect(() => {
    const given = new URLSearchParams(window.location.search).get('email');
    if (given) setEmail(given); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setUnverified(false);
    setResendInfo('');
    const invalid = firstInvalid(formRef.current, t); // z6: our own message, not the browser's English bubble
    if (invalid) { setError(invalid); return; }
    setLoading(true);
    try {
      await login(email, password, new URLSearchParams(window.location.search).get('next'), rememberMe);
    } catch (err) {
      setError(errorText(err, t, lang, 'Giriş başarısız'));
      setUnverified(isEmailNotVerified(err));
    } finally {
      setLoading(false);
    }
  }

  /** The Google credential is posted to the backend; "Beni hatırla" applies to it too. */
  async function handleGoogle(idToken: string) {
    setError('');
    setLoading(true);
    try {
      await loginWithGoogle(idToken, new URLSearchParams(window.location.search).get('next'), rememberMe);
    } catch (err) {
      setError(errorText(err, t, lang, GOOGLE_FAILED_MESSAGE));
    } finally {
      setLoading(false);
    }
  }

  /** D72: an unverified account gets a fresh code and the same code screen as after sign-up. */
  async function handleResend() {
    setResendInfo('');
    try {
      await resendVerification(email);
    } catch (err) {
      // A code sent less than 60 s ago is still valid: go to the code screen anyway.
      if (cooldownSeconds(err) === null) {
        setResendInfo(errorText(err, t, lang, 'Gönderilemedi'));
        return;
      }
    }
    router.push(verifyPath(email, new URLSearchParams(window.location.search).get('next')));
  }

  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden">
      <PhotoBackground />

      {/* Login Card */}
      <div className="relative w-full max-w-md mx-4 z-10">
        <div className="bg-surface-container-lowest/95 backdrop-blur-xl rounded-2xl p-6 sm:p-8 flex flex-col border border-outline-variant">
          {/* Logo */}
          <div className="flex flex-col items-center text-center mb-6">
            <div className="flex items-center gap-2 mb-2">
              <span aria-hidden="true" className="material-symbols-outlined text-primary text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>flight</span>
              <span className="text-2xl font-bold text-on-surface">Waylo</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container mb-3">
              <span aria-hidden="true" className="material-symbols-outlined text-secondary text-sm" style={{ fontVariationSettings: "'FILL' 1" }}>luggage</span>
              <span className="text-xs text-secondary uppercase tracking-wider font-semibold">{t('Seyahatinizi Paketleyin')}</span>
            </div>
            <h1 className="text-lg font-semibold text-on-surface mb-1">{t('Giriş Yap')}</h1>
            <p className="text-sm text-on-surface-variant max-w-xs">{t('Seyahatinizi planlayın: uçuş, otel ve araç kiralama bir arada')}</p>
          </div>

          <Suspense fallback={null}>
            <LoginMessage />
          </Suspense>

          <FormError id={`${uid}-err`} message={error} attempt={attempt} icon="error" scope={formRef}
            className="mb-4 p-3 bg-error-container rounded-lg text-on-error-container text-sm flex items-center gap-2" />

          <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${uid}-email`} className="text-sm font-medium text-on-surface">{t('E-posta')}</label>
              <div className="relative">
                <span aria-hidden="true" className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-xl pointer-events-none">alternate_email</span>
                <input id={`${uid}-email`} type="email" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="ornek@eposta.com" required aria-invalid={error ? true : undefined} aria-describedby={error ? `${uid}-err` : undefined}
                  className="w-full pl-11 pr-4 py-3 bg-surface-container-low rounded-xl text-on-surface text-sm placeholder:text-outline outline-none focus:ring-2 focus:ring-primary/30 transition-all" />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${uid}-pass`} className="text-sm font-medium text-on-surface">{t('Şifre')}</label>
              <div className="relative">
                <span aria-hidden="true" className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-xl pointer-events-none">lock</span>
                <input id={`${uid}-pass`} type={showPassword ? 'text' : 'password'} value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder={t('Şifrenizi girin')} required aria-invalid={error ? true : undefined} aria-describedby={error ? `${uid}-err` : undefined}
                  className="w-full pl-11 pr-12 py-3 bg-surface-container-low rounded-xl text-on-surface text-sm placeholder:text-outline outline-none focus:ring-2 focus:ring-primary/30 transition-all" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? t('Şifreyi gizle') : t('Şifreyi göster')}
                  className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-on-surface-variant hover:text-on-surface transition-colors">
                  <span aria-hidden="true" className="material-symbols-outlined text-xl">{showPassword ? 'visibility_off' : 'visibility'}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <label className="flex min-h-11 items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={rememberMe} onChange={e => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-primary/30" />
                <span className="text-sm text-on-surface-variant">{t('Beni hatırla')}</span>
              </label>
              <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-sm text-primary font-medium hover:text-primary-hover transition-colors">
                {t('Şifremi Unuttum?')}
              </Link>
            </div>

            <button type="submit" disabled={loading}
              className="w-full py-3 bg-primary text-on-primary rounded-xl font-medium shadow-md hover:shadow-lg active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center gap-2">
              {loading ? (
                <div className="w-5 h-5 border-2 border-on-primary/30 border-t-on-primary rounded-full animate-spin" />
              ) : (
                <>{t('Giriş Yap')}{' '}<span aria-hidden="true" className="material-symbols-outlined text-lg">arrow_forward</span></>
              )}
            </button>
          </form>

          {/* i5: after the e-mail and password fields in the Tab order (it used to be the first stop of the page) */}
          {unverified && (
            <div className="mt-4 flex flex-col items-start gap-1 text-sm">
              <button type="button" onClick={handleResend}
                className="min-h-11 text-primary font-semibold hover:text-primary-hover transition-colors">
                {t('Doğrulama kodu gönder ve kodu gir')}
              </button>
              {resendInfo && <span role="status" className="text-on-surface-variant">{resendInfo}</span>}
            </div>
          )}

          {googleButtonVisible(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID) && (
            <div className="mt-4 flex flex-col gap-3">
              <div className="flex items-center gap-3 text-xs text-on-surface-variant" aria-hidden="true">
                <span className="h-px flex-1 bg-outline-variant" />veya<span className="h-px flex-1 bg-outline-variant" />
              </div>
              <GoogleSignInButton onCredential={handleGoogle} onError={setError} />
            </div>
          )}

          <div className="mt-5 text-center">
            <p className="text-sm text-on-surface-variant">
              {t('Hesabınız yok mu?')}{' '}
              <KeepNextLink href="/register" className="text-primary font-semibold hover:text-primary-hover transition-colors">{t('Kayıt Ol')}</KeepNextLink>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
'use client';

import { useId, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth';
import Link from 'next/link';
import PhotoBackground from '@/components/PhotoBackground';
import { KeepNextLink } from '@/components/KeepNextLink';
import { GoogleSignInButton } from '@/components/GoogleSignInButton';
import { GOOGLE_FAILED_MESSAGE, googleButtonVisible } from '@/lib/google-signin';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import { errorText } from '@/lib/error-text';
import { LegalNotice } from '@/components/legal/LegalNotice';
import { useT } from '@/lib/i18n-context';
import { firstInvalid } from '@/lib/native-validity';

const MISMATCH = 'Şifreler uyuşmuyor';

const PASSWORD_HINT = 'Şifre 10-128 karakter olmalı, en az bir harf ve bir rakam içermeli ve e-posta ile aynı olmamalı';
const isStrongPassword = (p: string, email?: string) =>
  p.length >= 10 && p.length <= 128 && /\p{L}/u.test(p) && /\p{N}/u.test(p) && (!email || p.toLowerCase() !== email.trim().toLowerCase());

export default function RegisterPage() {
  const { register, loginWithGoogle } = useAuth();
  const { t, lang } = useT();
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', confirm: '' });
  const { error, attempt, setError } = useFormError();
  // which field the error belongs to is decided by this code, never by the (translated) sentence
  const [errorKind, setErrorKind] = useState<'password' | 'mismatch' | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setErrorKind(null);
    const invalid = firstInvalid(formRef.current, t); // z6: our own message, not the browser's English bubble
    if (invalid) { setError(invalid); return; }
    if (form.password !== form.confirm) { setErrorKind('mismatch'); setError(t(MISMATCH)); return; }
    if (!isStrongPassword(form.password, form.email)) { setErrorKind('password'); setError(t(PASSWORD_HINT)); return; }
    setLoading(true);
    try {
      await register({ firstName: form.firstName, lastName: form.lastName, email: form.email, password: form.password }, new URLSearchParams(window.location.search).get('next'));
    } catch (cause) {
      setError(lang === 'tr' && cause instanceof Error && cause.message ? cause.message : errorText(cause, t, lang, t('Kayıt oluşturulamadı. Bu e-posta zaten kullanılmış olabilir.')));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async (idToken: string) => {
    setError(''); setErrorKind(null);
    setLoading(true);
    try {
      await loginWithGoogle(idToken, new URLSearchParams(window.location.search).get('next'), false);
    } catch (cause) {
      setError(lang === 'tr' && cause instanceof Error && cause.message ? cause.message : t(GOOGLE_FAILED_MESSAGE));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden">
      <PhotoBackground />

      <div className="relative w-full max-w-md mx-4 z-10">
        <div className="bg-surface-container-lowest/95 backdrop-blur-xl rounded-2xl p-6 sm:p-8 flex flex-col border border-outline-variant">
          {/* Logo */}
          <div className="flex flex-col items-center text-center mb-5">
            <div className="flex items-center gap-2 mb-2">
              <span aria-hidden="true" className="material-symbols-outlined text-primary text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>flight</span>
              <span className="text-2xl font-bold text-on-surface">Waylo</span>
            </div>
            <h1 className="text-lg font-semibold text-on-surface mb-1">{t('Hesap Oluştur')}</h1>
            <p className="text-sm text-on-surface-variant">{t("Waylo'ya katılmak için bilgilerinizi girin")}</p>
          </div>

          <FormError id={`${uid}-err`} message={error} attempt={attempt} icon="error" scope={formRef}
            className="mb-4 p-3 bg-error-container rounded-lg text-on-error-container text-sm flex items-center gap-2" />

          <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor={`${uid}-first`} className="text-xs font-medium text-on-surface-variant">{t('Ad')}</label>
                <div className="relative">
                  <span aria-hidden="true" className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">person</span>
                  <input id={`${uid}-first`} type="text" value={form.firstName} onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))} required
                    className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-surface-container-low text-on-surface text-sm placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30"
                    placeholder={t('Adınız')} />
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={`${uid}-last`} className="text-xs font-medium text-on-surface-variant">{t('Soyad')}</label>
                <div className="relative">
                  <span aria-hidden="true" className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">badge</span>
                  <input id={`${uid}-last`} type="text" value={form.lastName} onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))} required
                    className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-surface-container-low text-on-surface text-sm placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30"
                    placeholder={t('Soyadınız')} />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-email`} className="text-xs font-medium text-on-surface-variant">{t('E-posta')}</label>
              <div className="relative">
                <span aria-hidden="true" className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">alternate_email</span>
                <input id={`${uid}-email`} type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} required
                  {...fieldErrorProps(`${uid}-err`, error && errorKind === null ? error : null)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface-container-low text-on-surface text-sm placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30"
                  placeholder="ornek@waylo.com" />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-pass`} className="text-xs font-medium text-on-surface-variant">{t('Şifre')}</label>
              <div className="relative">
                <span aria-hidden="true" className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">lock</span>
                <input id={`${uid}-pass`} type={showPass ? 'text' : 'password'} value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} required
                  {...fieldErrorProps(`${uid}-err`, errorKind === 'password' ? error : null)}
                  className="w-full pl-10 pr-12 py-2.5 rounded-xl bg-surface-container-low text-on-surface text-sm placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30"
                  placeholder={t('En az 10 karakter')} />
                <button type="button" onClick={() => setShowPass(!showPass)} aria-label={showPass ? t('Şifreyi gizle') : t('Şifreyi göster')} className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full">
                  <span aria-hidden="true" className="material-symbols-outlined text-outline text-[18px]">{showPass ? 'visibility_off' : 'visibility'}</span>
                </button>
              </div>
                <p className="text-xs text-on-surface-variant">{t(PASSWORD_HINT)}</p>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-confirm`} className="text-xs font-medium text-on-surface-variant">{t('Şifre Tekrar')}</label>
              <div className="relative">
                <span aria-hidden="true" className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">lock</span>
                <input id={`${uid}-confirm`} type="password" value={form.confirm} onChange={e => setForm(f => ({ ...f, confirm: e.target.value }))} required
                  {...fieldErrorProps(`${uid}-err`, errorKind === 'mismatch' ? error : null)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface-container-low text-on-surface text-sm placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30"
                  placeholder={t('Şifreyi tekrar girin')} />
              </div>
            </div>

            <LegalNotice kind="register" />
            <button type="submit" disabled={loading}
              className="w-full min-h-11 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold shadow-md hover:shadow-lg active:scale-[0.98] transition-all disabled:opacity-50 mt-1">
              {loading ? (
                <div className="w-5 h-5 border-2 border-on-primary/30 border-t-on-primary rounded-full animate-spin mx-auto" />
              ) : t('Kayıt Ol')}
            </button>
          </form>

          {googleButtonVisible(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID) && (
            <div className="mt-4 flex flex-col gap-3">
              <div className="flex items-center gap-3 text-xs text-on-surface-variant" aria-hidden="true">
                <span className="h-px flex-1 bg-outline-variant" />{t('veya')}<span className="h-px flex-1 bg-outline-variant" />
              </div>
              <GoogleSignInButton onCredential={handleGoogle} onError={(m) => { setErrorKind(null); setError(m); }} />
            </div>
          )}

          <p className="mt-4 text-center text-xs text-on-surface-variant">
            {t('Otel, araç kiralama, otobüs işletmeniz veya seyahat acenteniz mi var? {link} sayfasından başvurun.', { link: '{link}' }).split('{link}')[0]}<Link href="/isletme" className="font-semibold text-primary">Waylo İşletme</Link>{t('Otel, araç kiralama, otobüs işletmeniz veya seyahat acenteniz mi var? {link} sayfasından başvurun.', { link: '{link}' }).split('{link}')[1]}
          </p>

          <div className="mt-4 text-center">
            <p className="text-sm text-on-surface-variant">
              {t('Zaten hesabınız var mı?')}{' '}
              <KeepNextLink href="/login" className="text-primary font-semibold hover:text-primary-hover transition-colors">{t('Giriş Yap')}</KeepNextLink>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
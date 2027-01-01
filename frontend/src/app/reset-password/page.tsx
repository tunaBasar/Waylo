'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import PhotoBackground from '@/components/PhotoBackground';
import CodeInput from '@/components/CodeInput';
import ResendCodeButton from '@/components/ResendCodeButton';
import { useT } from '@/lib/i18n-context';
import type { TFn } from '@/lib/i18n';
import { tNode } from '@/lib/i18n-node';
import { errorText } from '@/lib/error-text';

const passwordHint = (t: TFn) => t('Şifre 10-128 karakter olmalı, en az bir harf ve bir rakam içermeli ve e-posta ile aynı olmamalı');
const isStrongPassword = (p: string, email?: string) =>
  p.length >= 10 && p.length <= 128 && /\p{L}/u.test(p) && /\p{N}/u.test(p) && (!email || p.toLowerCase() !== email.trim().toLowerCase());

function ResetContent() {
  const { t, lang } = useT();
  const { resetPassword, forgotPassword } = useAuth();
  const searchParams = useSearchParams();
  // D72: /forgot-password sends a code and opens this screen with ?email=
  const email = searchParams.get('email') || '';
  const [boxes, setBoxes] = useState<string[]>(['', '', '', '', '', '']);
  const code = boxes.join('');

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [codeFailed, setCodeFailed] = useState(0);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email) { setError(t('E-posta adresi bulunamadı. Şifremi unuttum ekranından tekrar deneyin.')); return; }
    if (code.length !== 6) { setError(t('E-postanıza gelen 6 haneli kodu girin')); return; }
    if (password !== confirm) { setError(t('Şifreler uyuşmuyor')); return; }
    if (!isStrongPassword(password, email)) { setError(passwordHint(t)); return; }

    setLoading(true);
    try {
      await resetPassword(email, code, password);
      setSuccess(true);
    } catch (err) {
      setError(errorText(err, t, lang, 'Şifre sıfırlanamadı'));
      setCodeFailed(n => n + 1); // D144 5: a wrong code empties the boxes and focuses the first
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative w-full max-w-md mx-4 z-10">
      <div className="bg-surface-container-lowest/95 backdrop-blur-xl rounded-2xl p-6 sm:p-8 flex flex-col items-center border border-outline-variant">
        <div className="flex items-center gap-2 mb-6">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>flight</span>
          <span className="text-2xl font-bold text-on-surface">Waylo</span>
        </div>

        {success ? (
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-success-container flex items-center justify-center mx-auto mb-4">
              <span aria-hidden="true" className="material-symbols-outlined text-on-success-container text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
            </div>
            <h2 className="text-lg font-semibold text-on-surface mb-2">{t('Şifre Güncellendi!')}</h2>
            <p className="text-sm text-on-surface-variant mb-6">{t('Yeni şifrenizle giriş yapabilirsiniz.')}</p>
            <Link href="/login"
              className="inline-flex items-center min-h-11 px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium shadow-md hover:shadow-lg transition-all">
              {t('Giriş Yap')}
            </Link>
          </div>
        ) : (
          <>
            <h1 className="text-lg font-semibold text-on-surface mb-1">{t('Yeni Şifre Belirle')}</h1>
            <p className="text-sm text-on-surface-variant mb-6 text-center">
              {email ? <>{tNode(t, '{email} adresine gelen 6 haneli kodu ve yeni şifrenizi girin. Kod 15 dakika geçerli.', 'email', <strong>{email}</strong>)}</> : t('Yeni şifrenizi girin')}
            </p>

            {error && (
              <div className="w-full mb-4 p-3 bg-error-container rounded-lg text-on-error-container text-sm flex items-center gap-2">
                <span aria-hidden="true" className="material-symbols-outlined text-base">error</span> {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="w-full flex flex-col gap-4">
              <div className="flex flex-col gap-2 items-center">
                <span className="text-xs font-medium text-on-surface-variant self-start">{t('Sıfırlama kodu')}</span>
                <CodeInput value={boxes} onChange={setBoxes} disabled={loading} label={t('Sıfırlama kodu')} clearOn={codeFailed} />
                {email && <ResendCodeButton send={() => forgotPassword(email)} onError={setError} onSent={() => setError('')} />}
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-on-surface-variant">{t('Yeni Şifre')}</label>
                <div className="relative">
                  <span aria-hidden="true" className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">lock</span>
                  <input type={showPass ? 'text' : 'password'} value={password}
                    onChange={e => setPassword(e.target.value)} required
                    className="w-full pl-10 pr-12 py-2.5 rounded-xl bg-surface-container-low text-on-surface text-sm placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30"
                    placeholder={t('En az 10 karakter')} />
                  <button type="button" onClick={() => setShowPass(!showPass)} aria-label={showPass ? t('Şifreyi gizle') : t('Şifreyi göster')} className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full">
                    <span aria-hidden="true" className="material-symbols-outlined text-outline text-[18px]">{showPass ? 'visibility_off' : 'visibility'}</span>
                  </button>
                </div>
                <p className="text-xs text-on-surface-variant">{passwordHint(t)}</p>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-on-surface-variant">{t('Şifre Tekrar')}</label>
                <div className="relative">
                  <span aria-hidden="true" className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">lock</span>
                  <input type="password" value={confirm}
                    onChange={e => setConfirm(e.target.value)} required
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface-container-low text-on-surface text-sm placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30"
                    placeholder={t('Şifreyi tekrar girin')} />
                </div>
              </div>

              <button type="submit" disabled={loading}
                className="w-full min-h-11 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold shadow-md hover:shadow-lg active:scale-[0.98] transition-all disabled:opacity-50">
                {loading ? (
                  <div className="w-5 h-5 border-2 border-on-primary/30 border-t-on-primary rounded-full animate-spin mx-auto" />
                ) : t('Şifreyi Güncelle')}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden">
      <PhotoBackground />
      <Suspense fallback={
        <div className="relative z-10 flex flex-col items-center">
          <div className="w-12 h-12 border-3 border-outline-variant border-t-primary rounded-full animate-spin" />
        </div>
      }>
        <ResetContent />
      </Suspense>
    </div>
  );
}
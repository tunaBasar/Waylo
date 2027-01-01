'use client';

import { announce } from '@/lib/a11y';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { verifiedLoginPath } from '@/lib/email-verification';
import PhotoBackground from '@/components/PhotoBackground';
import CodeInput from '@/components/CodeInput';
import ResendCodeButton from '@/components/ResendCodeButton';
import { readPendingNext, safePath } from '@/lib/pending-next';
import { FormError, useFormError } from '@/lib/form-errors';
import { useT } from '@/lib/i18n-context';
import type { TFn } from '@/lib/i18n';
import { tNode } from '@/lib/i18n-node';
import { errorText } from '@/lib/error-text';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

/** D72: register and unverified login land here with ?email=; the 6-digit code signs the user in. */
function CodeContent({ email, next }: { email: string; next: string | null }) {
  const { t, lang } = useT();
  const { verifyEmailCode, resendVerification } = useAuth();
  const [boxes, setBoxes] = useState<string[]>(['', '', '', '', '', '']);
  const { error, attempt, setError } = useFormError();
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const code = boxes.join('');
  // i5: the sixth digit sends the code by itself (once per code), the hint under the boxes says so
  const tried = useRef('');
  useEffect(() => {
    if (code.length === 6 && /^\d{6}$/.test(code) && !busy && tried.current !== code) {
      tried.current = code;
      announce(t('Kod tamam, doğrulanıyor.'));
      void submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (code.length !== 6) return;
    setBusy(true); setError(''); setInfo('');
    try {
      await verifyEmailCode(email, code, next);
    } catch (err) {
      setError(errorText(err, t, lang, 'Doğrulama başarısız'));
      setBusy(false);
    }
  }

  return (
    <div className="relative w-full max-w-md mx-4 z-10">
      <form onSubmit={submit} className="bg-surface-container-lowest/95 backdrop-blur-xl rounded-2xl p-8 flex flex-col items-center text-center border border-outline-variant gap-4">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>flight</span>
          <span className="text-2xl font-bold text-on-surface">Waylo</span>
        </div>
        <h1 className="text-lg font-semibold text-on-surface">{t('E-postanızı doğrulayın')}</h1>
        <p className="text-sm text-on-surface-variant">
          {tNode(t, '{email} adresine 6 haneli bir kod gönderdik. Kod 15 dakika geçerli.', 'email', <strong>{email}</strong>)}
        </p>
        <CodeInput value={boxes} onChange={setBoxes} disabled={busy} autoFocusFirst invalid={!!error} errorId="verify-error" clearOn={error ? attempt : 0} />
        <p className="text-xs text-on-surface-variant">{t('Altıncı hane girilince kod kendiliğinden gönderilir.')}</p>
        <FormError id="verify-error" message={error} attempt={attempt} />
        {info && <p role="status" className="text-sm text-on-surface-variant">{info}</p>}
        <button type="submit" disabled={busy || code.length !== 6}
          className="w-full min-h-11 py-3 bg-primary text-on-primary rounded-xl font-medium shadow-md hover:shadow-lg transition-all disabled:opacity-50">
          {t('Doğrula ve giriş yap')}
        </button>
        <ResendCodeButton send={() => resendVerification(email)} onError={setError}
          onSent={() => setInfo(t('Yeni kod gönderildi.'))} />
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'} className="text-sm text-primary font-medium hover:text-primary-hover transition-colors">
          {t('Giriş sayfasına dön')}
        </Link>
      </form>
    </div>
  );
}

/** Links sent before D72 (valid 24 h) still open /verify?token=. */
async function verifyLegacyLink(token: string, t: TFn): Promise<{ success: boolean; message: string }> {
  try {
    const res = await fetch(`${API_BASE}/api/auth/verify?token=${encodeURIComponent(token)}`);
    const body = await res.json();
    return { success: !!body.success, message: body.message ?? '' };
  } catch {
    return { success: false, message: t('Doğrulama sırasında bir hata oluştu') };
  }
}

function VerifyContent() {
  const searchParams = useSearchParams();
  const email = searchParams.get('email');
  const token = searchParams.get('token');
  if (email && !token) return <CodeContent email={email} next={safePath(searchParams.get('next'))} />;
  return <LegacyContent />;
}

function LegacyContent() {
  const { t } = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const urlNext = safePath(searchParams.get('next'));
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) return;

    verifyLegacyLink(token, t).then(result => {
      setStatus(result.success ? 'success' : 'error');
      setMessage(result.message);
    }).catch(() => {
      setStatus('error');
      setMessage(t('Doğrulama sırasında bir hata oluştu'));
    });
  }, [token, t]);

  useEffect(() => {
    if (status !== 'success') return;
    const timer = setTimeout(() => router.replace(verifiedLoginPath(urlNext || readPendingNext())), 1500);
    return () => clearTimeout(timer);
  }, [status, router, urlNext]);

  const displayStatus = token ? status : 'error';
  const displayMessage = token ? message : t('Doğrulama kodu için e-posta adresi bulunamadı. Lütfen giriş yapın.');

  return (
    <div className="relative w-full max-w-md mx-4 z-10">
      <div className="bg-surface-container-lowest/95 backdrop-blur-xl rounded-2xl p-8 flex flex-col items-center text-center border border-outline-variant">
        <div className="flex items-center gap-2 mb-6">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>flight</span>
          <span className="text-2xl font-bold text-on-surface">Waylo</span>
        </div>

        {displayStatus === 'loading' && (
          <>
            <div className="w-12 h-12 border-3 border-primary/30 border-t-primary rounded-full animate-spin mb-4" />
            <h2 className="text-lg font-semibold text-on-surface">{t('E-posta Doğrulanıyor...')}</h2>
            <p className="text-sm text-on-surface-variant mt-2">{t('Lütfen bekleyin')}</p>
          </>
        )}

        {displayStatus === 'success' && (
          <>
            <div className="w-16 h-16 rounded-full bg-success-container flex items-center justify-center mb-4">
              <span aria-hidden="true" className="material-symbols-outlined text-on-success-container text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
            </div>
            <h2 className="text-lg font-semibold text-on-surface">{t('E-posta Doğrulandı!')}</h2>
            <p className="text-sm text-on-surface-variant mt-2 mb-6">{displayMessage}</p>
            <Link href={(urlNext || readPendingNext()) ? `/login?next=${encodeURIComponent((urlNext || readPendingNext()) as string)}` : '/login'}
              className="inline-flex items-center min-h-11 px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium shadow-md hover:shadow-lg transition-all">
              {t('Giriş Yap')}
            </Link>
          </>
        )}

        {displayStatus === 'error' && (
          <>
            <div className="w-16 h-16 rounded-full bg-error-container flex items-center justify-center mb-4">
              <span aria-hidden="true" className="material-symbols-outlined text-on-error-container text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>error</span>
            </div>
            <h2 className="text-lg font-semibold text-on-surface">{t('Doğrulama Başarısız')}</h2>
            <p className="text-sm text-on-surface-variant mt-2 mb-6">{displayMessage}</p>
            <Link href="/login"
              className="inline-flex items-center min-h-11 px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium shadow-md hover:shadow-lg transition-all">
              {t('Girişe Dön')}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden">
      <PhotoBackground />
      <Suspense fallback={
        <div className="relative z-10 flex flex-col items-center">
          <div className="w-12 h-12 border-3 border-outline-variant border-t-primary rounded-full animate-spin" />
        </div>
      }>
        <VerifyContent />
      </Suspense>
    </div>
  );
}
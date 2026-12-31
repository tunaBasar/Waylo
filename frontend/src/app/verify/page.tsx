'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { verifiedLoginPath } from '@/lib/email-verification';
import PhotoBackground from '@/components/PhotoBackground';
import CodeInput from '@/components/CodeInput';
import ResendCodeButton from '@/components/ResendCodeButton';
import { readPendingNext, safePath } from '@/lib/pending-next';
import { FormError, useFormError } from '@/lib/form-errors';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

/** D72: register and unverified login land here with ?email=; the 6-digit code signs the user in. */
function CodeContent({ email, next }: { email: string; next: string | null }) {
  const { verifyEmailCode, resendVerification } = useAuth();
  const [boxes, setBoxes] = useState<string[]>(['', '', '', '', '', '']);
  const { error, attempt, setError } = useFormError();
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const code = boxes.join('');

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (code.length !== 6) return;
    setBusy(true); setError(''); setInfo('');
    try {
      await verifyEmailCode(email, code, next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Doğrulama başarısız');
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
        <h1 className="text-lg font-semibold text-on-surface">E-postanızı doğrulayın</h1>
        <p className="text-sm text-on-surface-variant">
          <strong>{email}</strong> adresine 6 haneli bir kod gönderdik. Kod 15 dakika geçerli.
        </p>
        <CodeInput value={boxes} onChange={setBoxes} disabled={busy} autoFocusFirst invalid={!!error} errorId="verify-error" />
        <FormError id="verify-error" message={error} attempt={attempt} />
        {info && <p role="status" className="text-sm text-on-surface-variant">{info}</p>}
        <button type="submit" disabled={busy || code.length !== 6}
          className="w-full min-h-11 py-3 bg-primary text-on-primary rounded-xl font-medium shadow-md hover:shadow-lg transition-all disabled:opacity-50">
          Doğrula ve giriş yap
        </button>
        <ResendCodeButton send={() => resendVerification(email)} onError={setError}
          onSent={() => setInfo('Yeni kod gönderildi.')} />
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'} className="text-sm text-primary font-medium hover:text-primary-hover transition-colors">
          Giriş sayfasına dön
        </Link>
      </form>
    </div>
  );
}

/** Links sent before D72 (valid 24 h) still open /verify?token=. */
async function verifyLegacyLink(token: string): Promise<{ success: boolean; message: string }> {
  try {
    const res = await fetch(`${API_BASE}/api/auth/verify?token=${encodeURIComponent(token)}`);
    const body = await res.json();
    return { success: !!body.success, message: body.message ?? '' };
  } catch {
    return { success: false, message: 'Doğrulama sırasında bir hata oluştu' };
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
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const urlNext = safePath(searchParams.get('next'));
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) return;

    verifyLegacyLink(token).then(result => {
      setStatus(result.success ? 'success' : 'error');
      setMessage(result.message);
    }).catch(() => {
      setStatus('error');
      setMessage('Doğrulama sırasında bir hata oluştu');
    });
  }, [token]);

  useEffect(() => {
    if (status !== 'success') return;
    const timer = setTimeout(() => router.replace(verifiedLoginPath(urlNext || readPendingNext())), 1500);
    return () => clearTimeout(timer);
  }, [status, router, urlNext]);

  const displayStatus = token ? status : 'error';
  const displayMessage = token ? message : 'Doğrulama kodu için e-posta adresi bulunamadı. Lütfen giriş yapın.';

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
            <h2 className="text-lg font-semibold text-on-surface">E-posta Doğrulanıyor...</h2>
            <p className="text-sm text-on-surface-variant mt-2">Lütfen bekleyin</p>
          </>
        )}

        {displayStatus === 'success' && (
          <>
            <div className="w-16 h-16 rounded-full bg-success-container flex items-center justify-center mb-4">
              <span aria-hidden="true" className="material-symbols-outlined text-on-success-container text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
            </div>
            <h2 className="text-lg font-semibold text-on-surface">E-posta Doğrulandı!</h2>
            <p className="text-sm text-on-surface-variant mt-2 mb-6">{displayMessage}</p>
            <Link href={(urlNext || readPendingNext()) ? `/login?next=${encodeURIComponent((urlNext || readPendingNext()) as string)}` : '/login'}
              className="inline-flex items-center min-h-11 px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium shadow-md hover:shadow-lg transition-all">
              Giriş Yap
            </Link>
          </>
        )}

        {displayStatus === 'error' && (
          <>
            <div className="w-16 h-16 rounded-full bg-error-container flex items-center justify-center mb-4">
              <span aria-hidden="true" className="material-symbols-outlined text-on-error-container text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>error</span>
            </div>
            <h2 className="text-lg font-semibold text-on-surface">Doğrulama Başarısız</h2>
            <p className="text-sm text-on-surface-variant mt-2 mb-6">{displayMessage}</p>
            <Link href="/login"
              className="inline-flex items-center min-h-11 px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium shadow-md hover:shadow-lg transition-all">
              Girişe Dön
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
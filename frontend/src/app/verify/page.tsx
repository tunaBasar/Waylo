'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { verifiedLoginPath } from '@/lib/email-verification';
import VideoBackground from '@/components/VideoBackground';
import { readPendingNext, safePath } from '@/lib/pending-next';

function VerifyContent() {
  const { verifyEmail } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const urlNext = safePath(searchParams.get('next'));
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) return;

    verifyEmail(token).then(result => {
      setStatus(result.success ? 'success' : 'error');
      setMessage(result.message);
    }).catch(() => {
      setStatus('error');
      setMessage('Doğrulama sırasında bir hata oluştu');
    });
  }, [token, verifyEmail]);

  useEffect(() => {
    if (status !== 'success') return;
    const timer = setTimeout(() => router.replace(verifiedLoginPath(urlNext || readPendingNext())), 1500);
    return () => clearTimeout(timer);
  }, [status, router, urlNext]);

  const displayStatus = token ? status : 'error';
  const displayMessage = token ? message : 'Doğrulama tokeni bulunamadı';

  return (
    <div className="relative w-full max-w-md mx-4 z-10">
      <div className="bg-surface-container-lowest/95 backdrop-blur-xl rounded-2xl p-8 flex flex-col items-center text-center border border-outline-variant">
        <div className="flex items-center gap-2 mb-6">
          <span className="material-symbols-outlined text-primary text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>flight</span>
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
              <span className="material-symbols-outlined text-on-success-container text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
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
              <span className="material-symbols-outlined text-on-error-container text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>error</span>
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
      <VideoBackground />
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
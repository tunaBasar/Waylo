'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import PhotoBackground from '@/components/PhotoBackground';
import { safePath } from '@/lib/pending-next';
import { useT } from '@/lib/i18n-context';
import { tNode } from '@/lib/i18n-node';
import { errorText } from '@/lib/error-text';

function SentContent() {
  const { t, lang } = useT();
  const { resendVerification } = useAuth();
  const params = useSearchParams();
  const email = params.get('email') ?? '';
  const next = safePath(params.get('next'));
  const [info, setInfo] = useState('');
  const [isError, setIsError] = useState(false);
  const [sending, setSending] = useState(false);

  async function handleResend() {
    if (!email) return;
    setSending(true);
    setInfo('');
    try {
      await resendVerification(email);
      setIsError(false);
      setInfo(t('Yeni kod gönderildi.'));
    } catch (err) {
      setIsError(true);
      setInfo(errorText(err, t, lang, 'Gönderilemedi'));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="relative w-full max-w-md mx-4 z-10">
      <div className="bg-surface-container-lowest/95 backdrop-blur-xl rounded-2xl p-8 flex flex-col items-center text-center border border-outline-variant">
        <div className="flex items-center gap-2 mb-6">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>flight</span>
          <span className="text-2xl font-bold text-on-surface">Waylo</span>
        </div>
        <div className="w-16 h-16 rounded-full bg-warning-container flex items-center justify-center mb-4">
          <span aria-hidden="true" className="material-symbols-outlined text-on-warning-container text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>mail</span>
        </div>
        <h1 className="text-lg font-semibold text-on-surface">{t('E-postanızı Doğrulayın')}</h1>
        <p className="text-sm text-on-surface-variant mt-2 mb-6">
          {email ? <>{tNode(t, '{email} adresine 6 haneli bir kod gönderdik.', 'email', <strong>{email}</strong>)}</> : t('E-posta adresinize 6 haneli bir kod gönderdik.')}
          {' '}{t('Kodu doğrulama ekranına girin.')}
        </p>
        {email && (
          <Link href={`/verify?email=${encodeURIComponent(email)}${next ? `&next=${encodeURIComponent(next)}` : ''}`}
            className="mb-4 min-h-11 px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium shadow-md hover:shadow-lg transition-all">
            {t('Kodu gir')}
          </Link>
        )}

        {info && (
          <p role="status" className={`text-sm mb-4 ${isError ? 'text-error' : 'text-on-surface-variant'}`}>{info}</p>
        )}

        <button type="button" onClick={handleResend} disabled={sending || !email}
          className="min-h-11 px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium shadow-md hover:shadow-lg transition-all disabled:opacity-50">
          {t('Tekrar gönder')}
        </button>
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'} className="mt-4 text-sm text-primary font-medium hover:text-primary-hover transition-colors">
          {t('Giriş sayfasına dön')}
        </Link>
      </div>
    </div>
  );
}

export default function VerifyEmailSentPage() {
  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden">
      <PhotoBackground />
      <Suspense fallback={null}>
        <SentContent />
      </Suspense>
    </div>
  );
}
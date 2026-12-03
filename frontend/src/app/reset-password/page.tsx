'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import VideoBackground from '@/components/VideoBackground';

const PASSWORD_HINT = 'Şifre 10-128 karakter olmalı, en az bir harf ve bir rakam içermeli ve e-posta ile aynı olmamalı';
const isStrongPassword = (p: string, email?: string) =>
  p.length >= 10 && p.length <= 128 && /\p{L}/u.test(p) && /\p{N}/u.test(p) && (!email || p.toLowerCase() !== email.trim().toLowerCase());

function ResetContent() {
  const { resetPassword } = useAuth();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!token) { setError('Geçersiz sıfırlama linki'); return; }
    if (password !== confirm) { setError('Şifreler uyuşmuyor'); return; }
    if (!isStrongPassword(password)) { setError(PASSWORD_HINT); return; }

    setLoading(true);
    try {
      await resetPassword(token, password);
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Şifre sıfırlanamadı');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative w-full max-w-md mx-4 z-10">
      <div className="bg-surface-container-lowest/95 backdrop-blur-xl rounded-2xl p-6 sm:p-8 flex flex-col items-center border border-outline-variant">
        <div className="flex items-center gap-2 mb-6">
          <span className="material-symbols-outlined text-primary text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>flight</span>
          <span className="text-2xl font-bold text-on-surface">Waylo</span>
        </div>

        {success ? (
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-success-container flex items-center justify-center mx-auto mb-4">
              <span className="material-symbols-outlined text-on-success-container text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
            </div>
            <h2 className="text-lg font-semibold text-on-surface mb-2">Şifre Güncellendi!</h2>
            <p className="text-sm text-on-surface-variant mb-6">Yeni şifrenizle giriş yapabilirsiniz.</p>
            <Link href="/login"
              className="inline-flex items-center min-h-11 px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium shadow-md hover:shadow-lg transition-all">
              Giriş Yap
            </Link>
          </div>
        ) : (
          <>
            <h1 className="text-lg font-semibold text-on-surface mb-1">Yeni Şifre Belirle</h1>
            <p className="text-sm text-on-surface-variant mb-6">Yeni şifrenizi girin</p>

            {error && (
              <div className="w-full mb-4 p-3 bg-error-container rounded-lg text-on-error-container text-sm flex items-center gap-2">
                <span className="material-symbols-outlined text-base">error</span> {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="w-full flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-on-surface-variant">Yeni Şifre</label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">lock</span>
                  <input type={showPass ? 'text' : 'password'} value={password}
                    onChange={e => setPassword(e.target.value)} required
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-surface-container-low text-on-surface text-sm placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30"
                    placeholder="En az 10 karakter" />
                  <button type="button" onClick={() => setShowPass(!showPass)} className="absolute right-3 top-1/2 -translate-y-1/2">
                    <span className="material-symbols-outlined text-outline text-[18px]">{showPass ? 'visibility_off' : 'visibility'}</span>
                  </button>
                </div>
                <p className="text-xs text-on-surface-variant">{PASSWORD_HINT}</p>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-on-surface-variant">Şifre Tekrar</label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">lock</span>
                  <input type="password" value={confirm}
                    onChange={e => setConfirm(e.target.value)} required
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface-container-low text-on-surface text-sm placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30"
                    placeholder="Şifreyi tekrar girin" />
                </div>
              </div>

              <button type="submit" disabled={loading}
                className="w-full min-h-11 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold shadow-md hover:shadow-lg active:scale-[0.98] transition-all disabled:opacity-50">
                {loading ? (
                  <div className="w-5 h-5 border-2 border-on-primary/30 border-t-on-primary rounded-full animate-spin mx-auto" />
                ) : 'Şifreyi Güncelle'}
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
      <VideoBackground />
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
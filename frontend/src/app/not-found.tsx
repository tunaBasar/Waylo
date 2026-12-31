'use client';

import Link from 'next/link';
import { useT } from '@/lib/i18n-context';

export default function NotFound() {
  const { t } = useT();
  return (
    <div className="min-h-screen flex items-center justify-center bg-surface relative overflow-hidden px-4">
      <div className="absolute -top-32 -left-32 w-80 h-80 rounded-full bg-primary/8 blur-3xl" />
      <div className="absolute -bottom-20 -right-20 w-64 h-64 rounded-full bg-error/10 blur-3xl" />

      <div className="text-center relative z-10">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary shadow-lg mb-6">
          <span aria-hidden="true" className="material-symbols-outlined text-on-primary text-2xl">flight</span>
        </div>

        <p aria-hidden="true" className="text-8xl font-bold text-outline/20 mb-4">404</p>
        <h1 className="text-2xl font-semibold text-on-surface mb-2">{t('Sayfa Bulunamadı')}</h1>
        <p className="text-on-surface-variant text-sm mb-8 max-w-md mx-auto">
          {t('Aradığınız sayfa mevcut değil veya taşındı. Ana sayfaya dönerek devam edebilirsiniz.')}
        </p>

        <Link href="/"
          className="inline-flex min-h-11 items-center gap-2 px-6 py-3 bg-primary text-on-primary rounded-xl font-medium shadow-md hover:shadow-lg active:scale-[0.98] transition-all text-sm">
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">home</span> {t('Ana Sayfaya Dön')}
        </Link>
      </div>
    </div>
  );
}
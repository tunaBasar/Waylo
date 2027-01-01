'use client';

/** z6 (Ece): after the closing the customer lands here instead of a silent login page: what is erased, what is kept, why. */
import Link from 'next/link';
import PhotoBackground from '@/components/PhotoBackground';
import { useT } from '@/lib/i18n-context';
import { ACCOUNT_CLOSED_MAIL_TEXT, ACCOUNT_CLOSED_TITLE, ACCOUNT_CLOSED_WHY_TEXT, WHAT_IS_DELETED_TEXT, WHAT_STAYS_TEXT } from '@/lib/account-closing';

export default function AccountClosedPage() {
  const { t } = useT();
  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden">
      <PhotoBackground />
      <div className="relative w-full max-w-md mx-4 z-10">
        <div className="bg-surface-container-lowest/95 backdrop-blur-xl rounded-2xl p-8 flex flex-col gap-3 text-left border border-outline-variant" data-testid="account-closed">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="material-symbols-outlined text-primary text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>flight</span>
            <span className="text-2xl font-bold text-on-surface">Waylo</span>
          </div>
          <h1 className="text-lg font-semibold text-on-surface">{t(ACCOUNT_CLOSED_TITLE)}</h1>
          <p className="text-sm text-on-surface">{t(WHAT_IS_DELETED_TEXT)}</p>
          <p className="text-sm text-on-surface">{t(WHAT_STAYS_TEXT)} {t(ACCOUNT_CLOSED_WHY_TEXT)}</p>
          <p className="text-sm text-on-surface-variant flex items-start gap-2">
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">mail</span>
            {t(ACCOUNT_CLOSED_MAIL_TEXT)}
          </p>
          <Link href="/" className="self-start min-h-11 inline-flex items-center px-6 bg-primary text-on-primary rounded-xl font-medium">{t('Ana sayfaya dön')}</Link>
        </div>
      </div>
    </div>
  );
}

'use client';

import { Suspense, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import Link from 'next/link';
import { partnerApi } from '@/lib/partner';
import { SurfaceGuard } from '@/components/SurfaceGuard';
import { Notice } from '@/components/Notice';
import { CustomerHeader } from '@/components/shell/CustomerHeader';
import { CustomerBottomBar } from '@/components/shell/CustomerBottomBar';
import { SlowNetworkNotice } from '@/components/SlowNetworkNotice';
import { DateChangeBar } from '@/components/DateChangeFlow';
import { useT } from '@/lib/i18n-context';
import { LanguageFooterLinks } from '@/components/i18n/LanguageChoice';
import { LegalFooterLinks } from '@/components/legal/LegalSections';

const footerLink = 'flex min-h-11 min-w-11 items-center rounded-lg font-semibold hover:text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary';

/** D103 customer shell (PHOTO-LED-DESIGN-CONTRACT 6.1): top header, bottom bar below 1024 px. Partner/admin keep SurfaceShell. */
export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [hasMembership, setHasMembership] = useState(false);

  // Customers who belong to an organization get one link to the partner surface.
  useEffect(() => {
    if (!user || user.role === 'ADMIN') return;
    let cancelled = false;
    partnerApi.myMemberships()
      .then(res => { if (!cancelled) setHasMembership((res.data ?? []).some(m => m.status === 'ACTIVE')); })
      .catch(() => { if (!cancelled) setHasMembership(false); });
    return () => { cancelled = true; };
  }, [user]);

  const member = !!user && hasMembership;
  const { t } = useT();

  return (
    <SurfaceGuard>
      {/* --customer-bottom-bar: height of the phone bottom bar (56 px row + 1 px border + safe area), 0 from 1024 px; fixed bars sit above it */}
      <div className="customer-type min-h-screen overflow-x-clip bg-surface [--customer-bottom-bar:calc(57px+env(safe-area-inset-bottom))] lg:[--customer-bottom-bar:0px]">
        <a href="#icerik"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-on-primary">
          {t('İçeriğe geç')}
        </a>
        <CustomerHeader hasMembership={member} />
        <main id="icerik" tabIndex={-1} className="mx-auto w-full max-w-[1200px] px-4 pb-28 pt-4 outline-none lg:px-6 lg:pb-10 lg:pt-6">
          <Suspense fallback={null}><Notice /></Suspense>
          <DateChangeBar />
          {/* HIZ 01.01.2027: the footer starts below the window while a page loads, so content arriving later never shifts it (CLS 0.36) */}
          <div className="min-h-[100svh]">{children}</div>
          <footer className="mt-12 flex flex-wrap gap-x-6 border-t border-outline-variant pt-2 text-sm text-on-surface-variant">
            <Link href="/yardim" className={footerLink}>{t('Yardım')}</Link>
            <Link href="/isletme" className={footerLink}>{t('Waylo İşletme')}</Link>
            <Link href="/kurumsal" className={footerLink}>{t('Kurumsal ve grup')}</Link>
            {member && <Link href="/partner" className={`${footerLink} lg:hidden`}>{t('İşletme Paneli')}</Link>}
            <LegalFooterLinks />
            <LanguageFooterLinks className="ml-auto text-sm" />
          </footer>
        </main>
        <CustomerBottomBar />
        <SlowNetworkNotice />
      </div>
    </SurfaceGuard>
  );
}

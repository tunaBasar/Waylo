'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useT } from '@/lib/i18n-context';
import { errorCode, mayHaveRunningPayment } from '@/lib/error-page';

export type ErrorSurface = 'customer' | 'partner' | 'admin';

const HOME: Record<ErrorSurface, string> = { customer: '/', partner: '/partner', admin: '/admin' };
const btn = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-transform active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/**
 * The calm page of a crashed screen inside its own frame (the header and menu of the surface stay usable). Only true
 * words: "your orders and payments are not affected" only where no purchase or payment can have been running.
 */
export function ErrorView({ error, reset, surface }: { error: Error & { digest?: string }; reset: () => void; surface: ErrorSurface }) {
  const { t } = useT();
  const path = usePathname() ?? '';
  const heading = useRef<HTMLHeadingElement>(null);
  const code = errorCode(error, path);
  useEffect(() => { heading.current?.focus(); }, []);
  const money = mayHaveRunningPayment(path);
  return (
    <section role="alert" aria-labelledby="error-title" className="mx-auto max-w-lg space-y-4 py-12 text-center" data-testid="error-page">
      <span aria-hidden="true" className="material-symbols-outlined text-[40px] text-on-surface-variant">cloud_off</span>
      <h1 id="error-title" ref={heading} tabIndex={-1} className="text-2xl font-bold text-on-surface outline-none">{t('Bu sayfa açılamadı.')}</h1>
      <p className="text-sm text-on-surface-variant">
        {surface !== 'customer' ? t('Sayfayı yeniden deneyin. Sorun sürerse hata kodunu destek ekibine iletin.')
          : money ? t('Bir işlem yapıyorduysanız sonucunu Seyahatlerim sayfasında görebilirsiniz. Lütfen işlemi tekrarlamadan önce oraya bakın.')
          : t('Siparişleriniz ve ödemeleriniz etkilenmedi.')}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" onClick={reset} className={`${btn} bg-primary text-on-primary`}>{t('Tekrar dene')}</button>
        <Link href={HOME[surface]} className={`${btn} border border-outline-variant text-on-surface`}>{surface === 'customer' ? t('Ana sayfa') : t('Panel ana sayfası')}</Link>
        {surface === 'customer' && <Link href="/orders" className={`${btn} border border-outline-variant text-on-surface`}>{t('Seyahatlerim')}</Link>}
      </div>
      <p className="text-xs text-on-surface-variant">{t('Hata kodu: {code}', { code })}</p>
    </section>
  );
}

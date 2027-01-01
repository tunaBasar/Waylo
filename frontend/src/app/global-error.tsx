'use client';

import { useEffect, useRef } from 'react';
import { errorCode } from '@/lib/error-page';
import './globals.css';

/**
 * The root layout itself crashed (no language, theme or session provider): one plain page in Turkish and English with a
 * way back. Never Next's own English default page. Nothing about payments: the page cannot know what was running.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const code = errorCode(error, typeof window === 'undefined' ? '' : window.location.pathname);
  const btn = 'inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-sm font-semibold';
  return (
    <html lang="tr">
      <body className="min-h-screen bg-surface px-4 text-on-surface">
        <main role="alert" aria-labelledby="global-error-title" className="mx-auto max-w-lg space-y-4 py-16 text-center" data-testid="global-error">
          <h1 id="global-error-title" ref={heading} tabIndex={-1} className="text-2xl font-bold outline-none">Bu sayfa açılamadı.</h1>
          <p className="text-sm text-on-surface-variant" lang="en">This page could not be opened.</p>
          <p className="text-sm text-on-surface-variant">Bir işlem yapıyorduysanız sonucunu Seyahatlerim sayfasında görebilirsiniz.
            <span lang="en"> If you were doing something, Seyahatlerim (My trips) shows its result.</span></p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={reset} className={`${btn} bg-primary text-on-primary`}>Tekrar dene · Try again</button>
            {/* plain links: the router may be what broke */}
            {/* eslint-disable @next/next/no-html-link-for-pages */}
            <a href="/" className={`${btn} border border-outline-variant`}>Ana sayfa · Home</a>
            <a href="/orders" className={`${btn} border border-outline-variant`}>Seyahatlerim · My trips</a>
            {/* eslint-enable @next/next/no-html-link-for-pages */}
          </div>
          <p className="text-xs text-on-surface-variant">Hata kodu · Error code: {code}</p>
        </main>
      </body>
    </html>
  );
}

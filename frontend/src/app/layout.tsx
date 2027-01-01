import type { Metadata } from 'next';
import { Suspense } from 'react';
import localFont from 'next/font/local';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import { ToastProvider } from '@/components/Toast';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import { LANG_INIT_SCRIPT, LanguageRoot } from '@/lib/i18n-server';
import { DocumentTitle } from '@/components/i18n/DocumentTitle';
import { DetectedLanguageNote } from '@/components/i18n/DetectedLanguageNote';
import { LiveRegion } from '@/components/LiveRegion';
import { RouteFocus } from '@/components/RouteFocus';

// WEB-D101 1.4: Fira Sans for body and display, like the app. The files are in src/fonts (no network at build time, see its
// README): one woff2 per weight holding Google's latin and latin-ext ranges, so ₺, ğ, ş, İ and ı come from the same file.
const body = localFont({
  src: [
    { path: '../fonts/fira-sans-400.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/fira-sans-500.woff2', weight: '500', style: 'normal' },
    { path: '../fonts/fira-sans-600.woff2', weight: '600', style: 'normal' },
    { path: '../fonts/fira-sans-700.woff2', weight: '700', style: 'normal' },
    { path: '../fonts/fira-sans-800.woff2', weight: '800', style: 'normal' },
  ],
  // HIZ 01.01.2027: not preloaded. On a weak phone connection five preloaded weights (210 KB) took the line before the
  // page script and the first paint waited for both; the text now paints in the fallback font and swaps.
  variable: '--font-body', display: 'swap', preload: false,
});
// Source Code Pro is a variable font on Google too: one file, used at 500 and 600.
const mono = localFont({ src: '../fonts/source-code-pro-wght.woff2', weight: '500 600', style: 'normal', variable: '--font-mono-face', display: 'swap', preload: false });
// HIZ 01.01.2027: Material Symbols with only the icons of src/ (scripts/icons-used.mjs, scripts/icon-subset.py); block, so a
// ligature name never shows as a word.
const icons = localFont({ src: '../fonts/material-symbols-subset.woff2', weight: '400', style: 'normal', variable: '--font-icons', display: 'block' });

export const metadata: Metadata = {
  // WCAG 2.4.2: every page says where it is ("Oteller | Waylo"); the home page takes the default.
  title: { default: 'Waylo: otel, uçak, otobüs ve araç tek sepette', template: '%s | Waylo' },
  description: 'Otel, uçak, otobüs ve araç kiralamayı tek sepette birleştiren seyahat platformu',
  // D131: the link card of the home page and of every page without its own (Turkish for robots)
  openGraph: { type: 'website', siteName: 'Waylo', title: 'Waylo: otel, uçak, otobüs ve araç tek sepette',
    description: 'Otel, uçak, otobüs ve araç kiralamayı tek sepette birleştiren seyahat platformu', locale: 'tr_TR' },
  twitter: { card: 'summary', title: 'Waylo: otel, uçak, otobüs ve araç tek sepette' },
  appleWebApp: { title: 'Waylo', capable: true, statusBarStyle: 'default' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The head script sets data-theme before the first paint, so React sees an <html> attribute it did not render.
    <html lang="tr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: LANG_INIT_SCRIPT }} />
      </head>
      <body className={`${body.variable} ${mono.variable} ${icons.variable} bg-surface min-h-screen`}>
        <LiveRegion />
        {/* No white page when the JavaScript does not run (blocked, or a weak connection gave up on it). */}
        <noscript>
          <div style={{ padding: '2rem 1rem', textAlign: 'center', fontFamily: 'sans-serif' }}>
            <p><strong>Waylo tarayıcınızda JavaScript ile çalışır.</strong> Lütfen JavaScript&apos;i açın ya da sayfayı yeniden yükleyin.</p>
            <p lang="en">Waylo needs JavaScript in your browser. Please turn it on or reload the page.</p>
          </div>
        </noscript>
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>}>
          <LanguageRoot>
          <DocumentTitle />
          <RouteFocus />
          <DetectedLanguageNote />
          <AuthProvider>
            <ToastProvider>
              {children}
            </ToastProvider>
          </AuthProvider>
          </LanguageRoot>
        </Suspense>
      </body>
    </html>
  );
}

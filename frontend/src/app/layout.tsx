import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Fira_Sans, Source_Code_Pro } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import { ToastProvider } from '@/components/Toast';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import { LANG_INIT_SCRIPT, LanguageRoot } from '@/lib/i18n-server';
import { DocumentTitle } from '@/components/i18n/DocumentTitle';
import { DetectedLanguageNote } from '@/components/i18n/DetectedLanguageNote';

// WEB-D101 1.4: Fira Sans for body and display, like the app; latin-ext for Turkish letters.
const body = Fira_Sans({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700', '800'], variable: '--font-body', display: 'swap' });
const mono = Source_Code_Pro({ subsets: ['latin', 'latin-ext'], weight: ['500', '600'], variable: '--font-mono-face', display: 'swap' });

export const metadata: Metadata = {
  // WCAG 2.4.2: every page says where it is ("Oteller | Waylo"); the home page takes the default.
  title: { default: 'Waylo: otel, uçak, otobüs ve araç tek sepette', template: '%s | Waylo' },
  description: 'Otel, uçak, otobüs ve araç kiralamayı tek sepette birleştiren seyahat platformu',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The head script sets data-theme before the first paint, so React sees an <html> attribute it did not render.
    <html lang="tr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: LANG_INIT_SCRIPT }} />
      </head>
      <body className={`${body.variable} ${mono.variable} bg-surface min-h-screen`}>
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>}>
          <LanguageRoot>
          <DocumentTitle />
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

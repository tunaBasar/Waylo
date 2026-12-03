import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Carlito, Crimson_Pro, Source_Code_Pro } from 'next/font/google';
import 'material-symbols/outlined.css';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import { ToastProvider } from '@/components/Toast';

const body = Carlito({ subsets: ['latin', 'latin-ext'], weight: ['400', '700'], variable: '--font-body', display: 'swap' });
const display = Crimson_Pro({ subsets: ['latin', 'latin-ext'], weight: ['600'], variable: '--font-display-face', display: 'swap' });
const mono = Source_Code_Pro({ subsets: ['latin', 'latin-ext'], weight: ['500', '600'], variable: '--font-mono-face', display: 'swap' });

export const metadata: Metadata = {
  title: 'Waylo - Travel Package Platform',
  description: 'Flight, hotel, and car rental package booking platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body className={`${body.variable} ${display.variable} ${mono.variable} bg-surface min-h-screen`}>
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>}>
          <AuthProvider>
            <ToastProvider>
              {children}
            </ToastProvider>
          </AuthProvider>
        </Suspense>
      </body>
    </html>
  );
}

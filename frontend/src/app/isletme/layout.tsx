import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: { absolute: 'Otelinizi, filonuzu, firmanızı veya turlarınızı listeleyin | Waylo İşletme', template: '%s | Waylo İşletme' },
  // D131: the link card of the business site (Turkish, like the site itself)
  description: 'Otel, araç kiralama, otobüs firması veya seyahat acentesi olarak Waylo üzerinden satış yapın.',
  openGraph: { type: 'website', siteName: 'Waylo İşletme', title: 'Otelinizi, filonuzu, firmanızı veya turlarınızı listeleyin', description: 'Otel, araç kiralama, otobüs firması veya seyahat acentesi olarak Waylo üzerinden satış yapın.', locale: 'tr_TR' },
  twitter: { card: 'summary', title: 'Waylo İşletme' },
};

/** Own layout of the public business site: no customer navigation. */
export default function BusinessLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-on-surface">
      <header className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 sm:px-10">
        <Link href="/isletme" className="flex items-baseline gap-3">
          <span className="font-display text-3xl font-bold text-primary">Waylo</span>
          <span className="border-l border-outline-variant pl-3 text-sm font-semibold text-on-surface-variant">İşletmeler için</span>
        </Link>
        <nav aria-label="İşletme sitesi" className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-on-surface-variant">
          <Link href="/isletme#nasil-isler" className="inline-flex min-h-11 items-center rounded-full px-2 hover:text-on-surface active:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Nasıl işler</Link>
          <Link href="/login?next=%2Fpartner" className="inline-flex min-h-11 items-center rounded-full px-2 hover:text-on-surface active:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">İşletme girişi</Link>
          <Link href="/isletme/basvuru" className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-on-primary transition-colors hover:bg-primary-hover active:bg-primary-pressed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">İşletme başvurusu yap</Link>
        </nav>
      </header>
      {children}
      <footer className="border-t border-outline-variant">
        <div className="mx-auto max-w-5xl px-5 py-6 text-sm text-on-surface-variant sm:px-10">
          <Link href="/" className="hover:text-on-surface">Waylo ana sayfa</Link>
        </div>
      </footer>
    </div>
  );
}

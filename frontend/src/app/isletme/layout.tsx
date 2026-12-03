import Link from 'next/link';

/** Own layout of the public business site: no customer navigation. */
export default function BusinessLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-on-surface">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 sm:px-10">
        <Link href="/isletme" className="flex items-baseline gap-3">
          <span className="font-display text-3xl text-on-surface">Waylo</span>
          <span className="border-l border-outline-variant pl-3 text-sm font-semibold text-on-surface-variant">İşletmeler için</span>
        </Link>
        <nav aria-label="İşletme sitesi" className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-on-surface-variant">
          <Link href="/isletme#nasil-isler" className="hover:text-on-surface">Nasıl işler</Link>
          <Link href="/login?next=%2Fpartner" className="hover:text-on-surface">İşletme girişi</Link>
          <Link href="/isletme/basvuru" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-on-primary">İşletme başvurusu yap</Link>
        </nav>
      </header>
      {children}
      <footer className="border-t border-outline-variant px-5 py-6 text-sm text-on-surface-variant sm:px-10">
        <Link href="/" className="hover:text-on-surface">Waylo ana sayfa</Link>
      </footer>
    </div>
  );
}

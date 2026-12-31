import Link from 'next/link';
import { useT } from '@/lib/i18n-context';
import { fillCompany, LEGAL_COMPANY } from '@/lib/legal-company';
import { LEGAL_PAGES, legalPath, type LegalSection } from '@/lib/legal-texts';
import { LegalLangNote, LegalT } from '@/components/legal/LegalLangNote';

/** "Taslak metin. Avukat onayından geçmedi." on top of every legal page and order document (DECISIONS-3112 6.1). */
export function DraftNote() {
  return <LegalLangNote />;
}

/** Sections of a legal text; company tokens are filled from legal-company (empty values show "[... eklenecek]"). */
export function LegalSections({ sections }: { sections: LegalSection[] }) {
  return (
    <>
      {sections.map((s) => (
        <section key={s.title} className="space-y-2">
          <h2 className="text-base font-semibold text-on-surface">{s.title}</h2>
          {s.body.map((p, n) => <p key={n} className="text-sm leading-relaxed text-on-surface">{fillCompany(p)}</p>)}
        </section>
      ))}
    </>
  );
}

const footerLink = 'flex min-h-11 items-center rounded-lg font-semibold hover:text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary';

/** 6.2: legal links of the customer footer. */
export function LegalFooterLinks() {
  const { t } = useT();
  return (
    <>
      {LEGAL_PAGES.map((p) => (
        <Link key={p.slug} href={legalPath(p.slug)} className={footerLink}><LegalT text={p.title} /></Link>
      ))}
      <p className="basis-full pb-2 text-xs" data-testid="footer-company">{fillCompany(t('{unvan} · MERSİS {mersis} · {adres}'), LEGAL_COMPANY, t)}</p>
    </>
  );
}

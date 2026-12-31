import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { DraftNote, LegalSections } from '@/components/legal/LegalSections';
import { LegalT } from '@/components/legal/LegalLangNote';
import { LEGAL_BASE_PATH, LEGAL_INDEX_TITLE, LEGAL_PAGES, legalPage } from '@/lib/legal-texts';

export function generateStaticParams() {
  return LEGAL_PAGES.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = legalPage((await params).slug);
  return { title: page?.title ?? LEGAL_INDEX_TITLE };
}

/** DECISIONS-3112 6.1: one draft legal page, same text as the app screen (legal-texts twin). */
export default async function LegalTextPage({ params }: { params: Promise<{ slug: string }> }) {
  const page = legalPage((await params).slug);
  if (!page) notFound();
  return (
    <article className="mx-auto max-w-2xl space-y-space-md" data-testid={`legal-page-${page.slug}`}>
      <Link href={LEGAL_BASE_PATH}
        className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
        <LegalT text={LEGAL_INDEX_TITLE} />
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight text-on-surface"><LegalT text={page.title} /></h1>
      <DraftNote />
      {/* 9.4: the text itself stays Turkish (binding), marked so for screen readers */}
      <div lang="tr"><LegalSections sections={page.sections} /></div>
    </article>
  );
}

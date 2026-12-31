import Link from 'next/link';
import type { Metadata } from 'next';
import { DraftNote } from '@/components/legal/LegalSections';
import { LEGAL_INDEX_TITLE, LEGAL_PAGES, legalPath } from '@/lib/legal-texts';

export const metadata: Metadata = { title: LEGAL_INDEX_TITLE };

/** DECISIONS-3112 6.1: list of the eight draft legal pages. */
export default function LegalIndexPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-space-md">
      <h1 className="text-2xl font-semibold tracking-tight text-on-surface">{LEGAL_INDEX_TITLE}</h1>
      <DraftNote />
      <ul className="divide-y divide-outline-variant rounded-xl bg-surface-container-lowest">
        {LEGAL_PAGES.map((p) => (
          <li key={p.slug}>
            <Link href={legalPath(p.slug)} data-testid={`legal-link-${p.slug}`}
              className="flex min-h-11 items-center justify-between px-4 py-3 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              {p.title}<span aria-hidden="true" className="material-symbols-outlined text-base text-on-surface-variant">chevron_right</span>
            </Link>
          </li>
        ))}
      </ul>
    </article>
  );
}

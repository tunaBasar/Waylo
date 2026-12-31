'use client';

import { useT } from '@/lib/i18n-context';

/** DECISIONS-3112 9: the legal text stays Turkish; English readers get this one line. Nothing in Turkish. */
export function TurkishBindingNote() {
  const { lang } = useT();
  if (lang !== 'en') return null;
  return (
    <p lang="en" className="rounded-lg bg-surface-container px-3 py-2 text-sm text-on-surface-variant">
      This notice is available in Turkish only. The Turkish text is binding.
    </p>
  );
}

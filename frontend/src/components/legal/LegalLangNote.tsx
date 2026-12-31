'use client';

import { useT } from '@/lib/i18n-context';
import { LEGAL_DRAFT_NOTE, LEGAL_TURKISH_BINDING_NOTE } from '@/lib/legal-texts';

/** DECISIONS-3112 6.1 and 9.4: the draft note, and for non Turkish visitors "The Turkish text is binding" (the text stays Turkish). */
export function LegalLangNote() {
  const { t, lang } = useT();
  return (
    <p role="note" data-testid="legal-draft-note"
      className="rounded-lg bg-warning-container p-3 text-sm font-semibold text-on-warning-container">
      {t(LEGAL_DRAFT_NOTE)}
      {lang !== 'tr' && <span className="block pt-1" data-testid="legal-binding-note">{t(LEGAL_TURKISH_BINDING_NOTE)}</span>}
    </p>
  );
}

/** 9.4: only the binding line, for Turkish-only blocks inside translated screens (seller box). */
export function LegalBindingLine() {
  const { t, lang } = useT();
  return lang === 'tr' ? null : <p className="pt-1" data-testid="legal-binding-note">{t(LEGAL_TURKISH_BINDING_NOTE)}</p>;
}

/** 9.4: interface text (titles, link names) through t. */
export function LegalT({ text }: { text: string }) {
  const { t } = useT();
  return <>{t(text)}</>;
}

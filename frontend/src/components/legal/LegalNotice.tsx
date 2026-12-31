'use client';

import Link from 'next/link';
import { useT } from '@/lib/i18n-context';
import {
  GUEST_NOTICE_TEXT, LICENCE_NOTICE_TEXT, PRIVACY_LINK_TEXT, REGISTER_NOTICE_TEXT, SEARCH_NOTICE_TEXT, TERMS_LINK_TEXT, legalPath,
} from '@/lib/legal-texts';

const TEXT = { guest: GUEST_NOTICE_TEXT, register: REGISTER_NOTICE_TEXT, licence: LICENCE_NOTICE_TEXT, search: SEARCH_NOTICE_TEXT } as const;
const link = 'inline-flex min-h-11 items-center font-semibold text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

/** DECISIONS-3112 6.2: information line with links on forms (no box). */
export function LegalNotice({ kind, className = '' }: { kind: keyof typeof TEXT; className?: string }) {
  const { t } = useT();
  return (
    <p className={`text-xs text-on-surface-variant ${className}`} data-testid={`legal-notice-${kind}`}>
      {t(TEXT[kind])}{' '}
      <Link href={legalPath('gizlilik')} target="_blank" className={link}>{t(PRIVACY_LINK_TEXT)}</Link>
      {kind === 'register' && <>{' · '}<Link href={legalPath('kullanim-kosullari')} target="_blank" className={link}>{t(TERMS_LINK_TEXT)}</Link></>}
    </p>
  );
}

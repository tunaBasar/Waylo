import Link from 'next/link';
import {
  GUEST_NOTICE_TEXT, LICENCE_NOTICE_TEXT, PRIVACY_LINK_TEXT, REGISTER_NOTICE_TEXT, TERMS_LINK_TEXT, legalPath,
} from '@/lib/legal-texts';

const TEXT = { guest: GUEST_NOTICE_TEXT, register: REGISTER_NOTICE_TEXT, licence: LICENCE_NOTICE_TEXT } as const;
const link = 'inline-flex min-h-11 items-center font-semibold text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

/** DECISIONS-3112 6.2: information line with links on forms (no box). */
export function LegalNotice({ kind }: { kind: keyof typeof TEXT }) {
  return (
    <p className="text-xs text-on-surface-variant" data-testid={`legal-notice-${kind}`}>
      {TEXT[kind]}{' '}
      <Link href={legalPath('gizlilik')} target="_blank" className={link}>{PRIVACY_LINK_TEXT}</Link>
      {kind === 'register' && <>{' · '}<Link href={legalPath('kullanim-kosullari')} target="_blank" className={link}>{TERMS_LINK_TEXT}</Link></>}
    </p>
  );
}

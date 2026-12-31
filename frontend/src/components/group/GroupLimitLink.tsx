'use client';

import { useT } from '@/lib/i18n-context';
import Link from 'next/link';
import { GROUP_LIMIT_LINK_TEXT } from '@/lib/group-request';

/** DECISIONS-3112-CONTRACT 7.2: shown at the limits of the search forms (9 flight passengers, 5 bus seats, 10 rooms). */
export function GroupLimitLink({ className = 'text-xs' }: { className?: string }) {
  const { t } = useT();
  return (
    <Link href="/kurumsal" data-testid="group-limit-link"
      className={`${className} inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2 hover:no-underline`}>
      {t(GROUP_LIMIT_LINK_TEXT)}
    </Link>
  );
}

'use client';

import { useT } from '@/lib/i18n-context';
import { creditText } from '@/lib/hotel-media';

/** One-line photo credit under a cover photo. Renders nothing without a credit. */
export function CoverCredit({ credit, className = '' }: { credit?: string | null; className?: string }) {
  const { t } = useT();
  const text = creditText(credit, t);
  if (!text) return null;
  return (
    <p className={`truncate text-xs text-on-surface-variant ${className}`} title={credit ?? undefined} data-testid="cover-credit">
      {text}
    </p>
  );
}

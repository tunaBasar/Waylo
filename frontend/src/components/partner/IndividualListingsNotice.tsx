'use client';

import { useEffect, useState } from 'react';
import { INDIVIDUAL_CLOSED_NOTICE, carSettingsApi, showIndividualClosedNotice } from '@/lib/org-application';
import type { BusinessType, LegalType } from '@/lib/partner';

/**
 * PERSONA-FIXES 11.5: private car listings are closed until the legal rules are done. Asks the public
 * `/api/car-settings` once; while it is unknown (loading or failed) nothing is shown instead of a guess.
 */
export function IndividualListingsNotice({ type, legalType, className = '' }: { type: BusinessType | null; legalType: LegalType | null; className?: string }) {
  const relevant = type === 'CAR_RENTAL' && legalType === 'INDIVIDUAL';
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    if (!relevant) return;
    let alive = true;
    carSettingsApi.get().then(r => { if (alive) setOpen(r.data.individualListingsOpen); }).catch(() => { if (alive) setOpen(null); });
    return () => { alive = false; };
  }, [relevant]);
  if (!showIndividualClosedNotice(type, legalType, open)) return null;
  return (
    <p className={`flex gap-3 rounded-xl bg-secondary-container px-4 py-3 text-sm text-on-secondary-container ${className}`} data-testid="individual-closed-notice">
      <span className="material-symbols-outlined shrink-0" aria-hidden="true">info</span>
      <span>{INDIVIDUAL_CLOSED_NOTICE}</span>
    </p>
  );
}

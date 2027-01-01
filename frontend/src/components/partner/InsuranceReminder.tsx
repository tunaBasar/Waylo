'use client';

/**
 * TOUR-TRUST-CONTRACT 1: reminder on the partner tour list while the agency has no approved policy that covers today.
 * Tours on sale keep selling until INSURANCE_GRACE_UNTIL, new tours are not published without it. Partner text Turkish.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { INSURANCE_GRACE_UNTIL } from '@/lib/tour-trust';
import { istanbulToday, partnerTourApi, type AgencyDocument } from '@/lib/tours';
import { usePartner } from '@/lib/partner-context';
import { isOrgStaff } from '@/lib/business-staff';

export function hasValidPolicy(docs: AgencyDocument[], today: string): boolean {
  return docs.some(d => d.type === 'PACKAGE_TOUR_INSURANCE' && d.status === 'APPROVED' && !!d.validFrom && d.validFrom <= today
    && !!d.validUntil && d.validUntil >= today);
}

export function InsuranceReminder({ organizationId }: { organizationId: string | null }) {
  const [missing, setMissing] = useState(false);
  // z3: documents are the owner's; staff get 403 there and have nothing to upload
  const staff = isOrgStaff(usePartner().membership);
  useEffect(() => {
    if (!organizationId || staff) return;
    let alive = true;
    partnerTourApi.documents(organizationId)
      .then(r => { if (alive) setMissing(!hasValidPolicy(r.data ?? [], istanbulToday())); })
      .catch(() => { /* the documents page shows the error */ });
    return () => { alive = false; };
  }, [organizationId, staff]);
  if (!missing || staff) return null;
  return (
    <p role="status" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="insurance-notice">
      Zorunlu paket tur sigortanız Waylo&apos;da onaylı değil. Yayındaki turlarınız {INSURANCE_GRACE_UNTIL.split('-').reverse().join('.')} tarihine
      kadar satışta kalır, yeni turlar poliçe onaylanmadan yayına alınmaz.{' '}
      <Link href="/partner/tour/documents" className="inline-flex min-h-11 items-center font-semibold underline">Poliçeyi yükleyin</Link>
    </p>
  );
}

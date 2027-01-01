'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { driverLicenceApi, LICENCE_PATH, type DriverLicence } from '@/lib/licence';
import { licenceOrderNote, licenceState, licenceStateLine } from '@/lib/licence-wait';
import { useT } from '@/lib/i18n-context';

/**
 * DECISIONS-3112 2.4: before the purchase, for each car pickup: the deadline note while the licence is under review, or
 * why the car cannot be ordered yet (with the licence form). Nothing for an approved licence or a guest.
 */
export function CarLicenceOrderNote({ pickups }: { pickups: string[] }) {
  const { user } = useAuth();
  const { t } = useT();
  const [licence, setLicence] = useState<DriverLicence | null | undefined>(undefined);
  useEffect(() => {
    if (!user) return;
    let alive = true;
    driverLicenceApi.get().then(l => { if (alive) setLicence(l); }).catch(() => { /* unknown: the server decides */ });
    return () => { alive = false; };
  }, [user]);
  if (pickups.length === 0) return null;
  // y4: one clear line with the state first (guests too), then the order notes
  const state = licenceState(!!user, licence);
  const first = [...pickups].sort()[0];
  const stateLine = licenceStateLine(state, first, t);
  const notes = user ? [...new Set(pickups)].map(p => licenceOrderNote(licence, p, undefined, t)).filter(n => n !== null) : [];
  const texts = [...new Set([...(stateLine ? [stateLine] : []), ...notes.map(n => n.text)])];
  if (texts.length === 0) return null;
  const blocked = state === 'GUEST' || state === 'NONE' || state === 'REJECTED' || notes.some(n => n.blocked);
  return (
    <div role="status" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="car-licence-order-note">
      {texts.map(t => <p key={t}>{t}</p>)}
      {blocked && <Link href={LICENCE_PATH} className="mt-1 inline-flex min-h-11 items-center font-medium underline">{t('Ehliyetime git')}</Link>}
    </div>
  );
}

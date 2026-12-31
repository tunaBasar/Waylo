'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { rentalLicenceText, type RentalLicenceLike } from '@/lib/licence-wait';
import { useT } from '@/lib/i18n-context';

/**
 * DECISIONS-3112 2.4: on a car order item, "Ehliyet onayı bekleniyor" with the deadline while the licence is under review,
 * or why Waylo cancelled the car. Renders nothing otherwise or when the rental cannot be read.
 */
export function CarLicenceWaitNote({ rentalId }: { rentalId: string }) {
  const [rental, setRental] = useState<RentalLicenceLike | null>(null);
  const { t } = useT();
  useEffect(() => {
    let alive = true;
    api.get<RentalLicenceLike>(`/api/rentals/${encodeURIComponent(rentalId)}`)
      .then(r => { if (alive) setRental(r.data ?? null); })
      .catch(() => { /* nothing to add */ });
    return () => { alive = false; };
  }, [rentalId]);
  const text = rentalLicenceText(rental, t);
  if (!text) return null;
  return (
    <p className="mt-2 rounded-lg bg-warning-container px-3 py-2 text-xs text-on-warning-container" data-testid="car-licence-wait">
      {text}
    </p>
  );
}

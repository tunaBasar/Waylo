'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { carQrBlockedText, type RentalLicenceLike } from '@/lib/licence-wait';
import { useT } from '@/lib/i18n-context';

/**
 * i6: the QR code of a car item only once its licence is approved. While it is under review: what is missing and until
 * when, instead of the code. Without a rental id (not a car) or when the rental cannot be read, the children show.
 */
export function CarQrGate({ rentalId, children }: { rentalId: string | null | undefined; children: ReactNode }) {
  const { t } = useT();
  const [rental, setRental] = useState<{ id: string; r: RentalLicenceLike | null } | null>(null);
  useEffect(() => {
    if (!rentalId) return;
    let alive = true;
    api.get<RentalLicenceLike>(`/api/rentals/${encodeURIComponent(rentalId)}`)
      .then(res => { if (alive) setRental({ id: rentalId, r: res.data ?? null }); })
      .catch(() => { if (alive) setRental({ id: rentalId, r: null }); });
    return () => { alive = false; };
  }, [rentalId]);
  if (!rentalId) return <>{children}</>;
  if (!rental || rental.id !== rentalId) return null; // not known yet: no code that may not be valid
  const blocked = carQrBlockedText(rental.r, t);
  if (!blocked) return <>{children}</>;
  return <p className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="car-qr-blocked">{blocked}</p>;
}

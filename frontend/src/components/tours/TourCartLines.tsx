'use client';

import Link from 'next/link';
import type { CartItem } from '@/lib/cart';
import { useT } from '@/lib/i18n-context';
import { AGENCY_CANCEL_NOTE, freeCancelLabel, travellerNamesText } from '@/lib/tours';
import { SellerBox } from '@/components/legal/SellerBox';
import { minimumSnapshotText } from '@/lib/tour-minimum';

/**
 * DECISIONS-3112 8.3: what the cart shows for a TOUR item under its title: travellers, the cancellation line, what the
 * agency's cancellation means, the seller box (agency and TÜRSAB number) and a way back to the tour to change date or
 * travellers (the way out of TOUR_SOLD_OUT, DEPARTURE_NOT_ON_SALE and the traveller errors).
 */
export function TourCartLines({ item }: { item: CartItem }) {
  const { t } = useT();
  const names = travellerNamesText(item.request.travellers);
  const tour = item.tour;
  return (
    <div className="space-y-1" data-testid="cart-tour">
      {names && <p className="text-xs text-on-surface-variant" data-testid="cart-tour-travellers">{names}</p>}
      {tour && <p className="text-xs text-on-surface-variant" data-testid="cart-cancel-rule">{freeCancelLabel(t, tour.freeCancelUntil, tour.freeCancelDays)}</p>}
      <p className="text-xs text-on-surface-variant">{t(AGENCY_CANCEL_NOTE)}</p>
      {tour && minimumSnapshotText(tour.minPeople, t) && <p className="text-xs text-on-surface-variant" data-testid="cart-tour-minimum">{minimumSnapshotText(tour.minPeople, t)}</p>}
      {tour && (
        <Link href={`/turlar/${encodeURIComponent(tour.tourId)}`}
          className="inline-flex min-h-11 items-center text-xs font-semibold text-primary underline underline-offset-4">
          {t('Tarihi veya katılımcıları değiştir')}
        </Link>
      )}
      <SellerBox vertical="TOUR" provider={item.place} licence={tour?.tursabNumber ?? null} />
    </div>
  );
}

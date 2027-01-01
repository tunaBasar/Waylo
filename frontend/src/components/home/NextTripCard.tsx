import Link from 'next/link';
import { displayItemText } from '@/lib/order-text';
import { cn } from '@/lib/utils';
import { NEXT_TRIP_TITLE, tripCountdown, tripDateLine, tripTitle, type NextTrip, type TripVertical } from '@/lib/next-trip';
import { useT } from '@/lib/i18n-context';

const ICONS: Record<TripVertical, string> = {
  FLIGHT: 'flight', HOTEL: 'hotel', BUS: 'directions_bus', CAR: 'directions_car', OTHER: 'luggage',
};

const ring = 'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container-lowest';
const action = cn('flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold transition-colors active:scale-[0.98]', ring);

/** NEXT-TRIP-CONTRACT 3 (D117): "Yaklaşan yolculuğunuz" on the customer home, above the search. */
export function NextTripCard({ trip, now, className }: { trip: NextTrip; now: Date; className?: string }) {
  const { t } = useT();
  // the stored Turkish line follows the page language like on the order page (class, gearbox, counted words)
  const title = displayItemText(tripTitle(trip.item), t);
  const dateLine = tripDateLine(trip, t);
  const countdown = tripCountdown(trip, now, t);
  const id = encodeURIComponent(trip.order.id);
  return (
    <section aria-labelledby="next-trip-title"
      className={cn('rounded-photo border border-outline-variant bg-surface-container-lowest p-4 shadow-card sm:p-5', className)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="next-trip-title" className="text-sm font-semibold text-on-surface-variant">{t(NEXT_TRIP_TITLE)}</h2>
        <span className="num-strong inline-flex items-center rounded-full bg-primary-container px-3 py-1 text-xs font-semibold text-on-primary-container">{countdown}</span>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container">
            <span aria-hidden="true" className="material-symbols-outlined text-[22px]">{ICONS[trip.vertical]}</span>
          </span>
          <div className="min-w-0">
            {title && <p className="truncate text-base font-bold text-on-surface">{title}</p>}
            {dateLine && <p className="num-strong text-sm text-on-surface-variant">{dateLine}</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/orders#order-${id}`} className={cn(action, 'bg-primary text-on-primary hover:bg-primary/90')}>{t('Ayrıntılar')}</Link>
          <Link href={`/orders/${id}/belge`} className={cn(action, 'border border-outline-variant text-primary hover:border-primary hover:bg-surface-container-low')}>
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">description</span>
            {t('Rezervasyon belgesi')}
          </Link>
        </div>
      </div>
    </section>
  );
}

'use client';

import { bagOptionText, bagQuantity, bagsOfPassenger, passengerTitle, setBagQuantity, type ChosenBag, type OfferBag } from '@/lib/flight-extras';
import { segmentTabText } from '@/lib/seat-map';
import { useT } from '@/lib/i18n-context';

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface';
const STEP = `inline-flex h-10 w-10 items-center justify-center rounded-lg border border-outline-variant bg-surface-container text-lg font-semibold text-primary transition hover:bg-surface-container-high active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 ${FOCUS}`;

type SegmentRef = { departureAirport: string; arrivalAirport: string; flightNumber: string };

/**
 * "Ek bagaj" (DUFFEL-PASSENGERS-BAGS-CONTRACT 4): per passenger and option a stepper 0..maxQuantity with
 * "23 kg valiz · ₺1.250" and the segments it covers. Not rendered without bag services.
 */
export function BagsSection({ bags, passengers, segments, chosen, onChange, notice }: {
  bags: OfferBag[]; passengers: number; segments: SegmentRef[] | null | undefined; chosen: ChosenBag[];
  onChange: (next: ChosenBag[]) => void; notice?: string | null;
}) {
  const { t } = useT();
  if (bags.length === 0) return null;
  const segs = segments ?? [];
  const covers = (b: OfferBag): string =>
    b.segmentIndexes.map(i => segs[i]).filter((g): g is SegmentRef => !!g).map(g => segmentTabText(g, t)).join(', ');
  const people = Array.from({ length: Math.max(1, passengers) }, (_, i) => i).filter(i => bagsOfPassenger(bags, i).length > 0);
  return (
    <section aria-labelledby="offer-bags-title" className="space-y-3 sm:rounded-lg sm:border sm:border-outline-variant sm:p-3" data-testid="offer-bags">
      <h3 id="offer-bags-title" className="text-sm font-semibold text-on-surface">{t('Ek bagaj')}</h3>
      {notice && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{notice}</p>}
      {people.map(p => (
        <div key={p} className="space-y-2">
          {passengers > 1 && <p className="text-sm font-medium text-on-surface">{passengerTitle(p, t)}</p>}
          <ul className="space-y-2">
            {bagsOfPassenger(bags, p).map(b => {
              const q = bagQuantity(chosen, b.id);
              const label = bagOptionText(b, t);
              const where = covers(b);
              const a11y = `${passengers > 1 ? `${passengerTitle(p, t)}, ` : ''}${label}`;
              return (
                <li key={b.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-on-surface">{label}</p>
                    {where && <p className="text-xs text-on-surface-variant">{where}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button type="button" className={STEP} aria-label={t('{a11y}, adedi azaltın', { a11y })} disabled={q <= 0}
                      onClick={() => onChange(setBagQuantity(chosen, b, q - 1))}><span aria-hidden="true">-</span></button>
                    <output aria-live="polite" aria-label={t('{a11y}: {count} adet', { a11y, count: q })} className="min-w-7 text-center font-mono text-sm tabular-nums text-on-surface">{q}</output>
                    <button type="button" className={STEP} aria-label={t('{a11y}, adedi artırın', { a11y })} disabled={q >= b.maxQuantity}
                      onClick={() => onChange(setBagQuantity(chosen, b, q + 1))}><span aria-hidden="true">+</span></button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

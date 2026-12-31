'use client';

import { googleMapsLink, previewLabel, type LatLon } from '@/lib/hotel-map';
import { HotelLocationMap } from './index';
import { useT } from '@/lib/i18n-context';

/**
 * "Konum" section of the hotel page (HOTEL-MAP-CONTRACT 3): a still preview (21:9 desktop, 16:9 phones) with one teal
 * pin, then the address and "Haritada açın" (Google Maps in a new tab). The preview is one link that does the same.
 */
export function HotelLocation({ point, address, city }: { point: LatLon; address: string | null | undefined; city: string | null | undefined }) {
  const { t } = useT();
  const href = googleMapsLink(point);
  const where = [address, city].filter((x) => x && x.trim()).join(' · ');
  return (
    <section id="konum" className="scroll-mt-24 space-y-3" aria-labelledby="konum-title" data-testid="hotel-location">
      <h2 id="konum-title" className="text-xl font-bold text-on-surface">{t('Konum')}</h2>
      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-photo bg-surface-container shadow-card lg:aspect-[21/9]">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true" inert>
          <HotelLocationMap point={point} />
        </div>
        <a href={href} target="_blank" rel="noopener" aria-label={previewLabel(address, city, t)}
          className="absolute inset-0 rounded-photo transition-colors hover:bg-on-surface/5 active:bg-on-surface/10 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-primary motion-reduce:transition-none" />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {where && (
          <p className="flex items-start gap-1 text-sm text-on-surface-variant">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">location_on</span>
            <span>{where}</span>
          </p>
        )}
        <a href={href} target="_blank" rel="noopener"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-primary px-4 text-sm font-semibold text-primary transition hover:bg-primary-container hover:text-on-primary-container active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none">
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">open_in_new</span>
          {t('Haritada açın')}
        </a>
      </div>
    </section>
  );
}

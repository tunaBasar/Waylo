'use client';

// "Olanaklar" and "Erişilebilirlik" blocks of the hotel page (DECISIONS-3112-CONTRACT 5.3). Only what the hotel
// entered is shown; without accessibility data the block says so and links to the support topic, never guesses.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import {
  accessibilityBlock, accessibilityDeclaration, amenityBlock,
  type HotelAmenitiesData,
} from '@/lib/hotel-amenities';

const card = 'rounded-photo bg-surface-container-lowest p-5 shadow-card lg:p-6';

function Items({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map(x => (
        <li key={x} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-surface-container px-3 text-sm text-on-surface">
          <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-primary">check</span>{x}
        </li>
      ))}
    </ul>
  );
}

/** GET /api/hotels/{id}/amenities; null while loading or after an error (then nothing is claimed). */
export function useHotelAmenities(hotelId: string | null | undefined): HotelAmenitiesData | null {
  const [loaded, setLoaded] = useState<{ id: string; data: HotelAmenitiesData } | null>(null);
  useEffect(() => {
    if (!hotelId) return;
    let cancelled = false;
    api.get<HotelAmenitiesData>(`/api/hotels/${encodeURIComponent(hotelId)}/amenities`)
      .then(res => { if (!cancelled && res.data) setLoaded({ id: hotelId, data: res.data }); })
      .catch(() => { /* a failed request shows nothing rather than claiming the hotel entered nothing */ });
    return () => { cancelled = true; };
  }, [hotelId]);
  return loaded && loaded.id === hotelId ? loaded.data : null;
}

export function HotelAmenities({ data }: { data: HotelAmenitiesData | null }) {
  const { t } = useT();
  if (!data) return null;
  const amenities = amenityBlock(data, t);
  const access = accessibilityBlock(data, t);
  const noAmenities = amenities.groups.length === 0 && amenities.rooms.length === 0;

  return (
    <div className="space-y-4 pt-4">
      <section aria-labelledby="amenities-title" className={card} data-testid="hotel-amenities">
        <h2 id="amenities-title" className="text-xl font-bold text-on-surface">{t('Olanaklar')}</h2>
        {noAmenities ? (
          <p className="mt-3 text-sm text-on-surface-variant">{t('Bu otel olanak bilgisi girmedi.')}</p>
        ) : (
          <div className="mt-4 space-y-4">
            {amenities.groups.map(g => (
              <div key={g.label} className="space-y-2">
                <h3 className="text-sm font-semibold text-on-surface">{g.label}</h3>
                <Items items={g.items} />
              </div>
            ))}
            {amenities.rooms.map(r => (
              <div key={r.name} className="space-y-2">
                <h3 className="text-sm font-semibold text-on-surface">{r.name}</h3>
                <Items items={r.items} />
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="access-title" className={card} data-testid="hotel-accessibility">
        <h2 id="access-title" className="text-xl font-bold text-on-surface">{t('Erişilebilirlik')}</h2>
        {access ? (
          <div className="mt-4 space-y-4">
            {access.lines.length > 0 && <Items items={access.lines} />}
            {access.rooms.map(r => (
              <div key={r.name} className="space-y-2">
                <h3 className="text-sm font-semibold text-on-surface">{r.name}</h3>
                <Items items={r.items} />
              </div>
            ))}
            {access.missing && (
              <div className="space-y-2" data-testid="accessibility-open">
                <p className="text-sm text-on-surface-variant">{access.missing}</p>
                <Link href="/support?topic=ACCESSIBILITY"
                  className="inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-primary underline-offset-2 hover:underline active:text-primary-pressed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                  {t('Erişilebilirlik hakkında yardım')}
                </Link>
              </div>
            )}
            <p className="text-xs text-on-surface-variant" data-testid="accessibility-declaration">
              {accessibilityDeclaration(data, t)}{' '}
              <Link href="/support?topic=ACCESSIBILITY" className="inline-flex min-h-11 items-center font-semibold text-primary underline">{t('Bize yazın')}</Link>
            </p>
          </div>
        ) : (
          <div className="mt-3 space-y-2" data-testid="accessibility-missing">
            <p className="text-sm text-on-surface-variant">{t('Bu otel erişilebilirlik bilgisi girmedi.')}</p>
            <Link href="/support?topic=ACCESSIBILITY"
              className="inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-primary underline-offset-2 hover:underline active:text-primary-pressed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              {t('Erişilebilirlik hakkında yardım')}
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}

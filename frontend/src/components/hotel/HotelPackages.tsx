'use client';

/**
 * D118 "Bu otelle hazır paketler" on the hotel detail page: compact cards (title, nights, creator, part icons)
 * linking to /paketler/{id}. Renders nothing while loading, on error or when no published package has this hotel.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import {
  curatedPackagePaths, creatorText, nightsText, packageParts, TRANSPORT_MODE_TEXT,
  type CuratedPackage, type CuratedPackagePage,
} from '@/lib/curated-packages';
import { HOTEL_PACKAGES_SIZE, packagesForHotel } from '@/lib/hotel-packages';
import { cn } from '@/lib/utils';
import { useT } from '@/lib/i18n-context';

const PART_ICON = { HOTEL: 'hotel', FLIGHT: 'flight', BUS: 'directions_bus', CAR: 'directions_car' } as const;
const PART_TEXT = { HOTEL: 'Otel', FLIGHT: TRANSPORT_MODE_TEXT.FLIGHT, BUS: TRANSPORT_MODE_TEXT.BUS, CAR: 'Araç' } as const;

export function HotelPackages({ hotelId, city }: { hotelId: string; city: string }) {
  const { t } = useT();
  const [loaded, setLoaded] = useState<{ key: string; items: CuratedPackage[] } | null>(null);
  const key = `${hotelId}|${city}`;

  useEffect(() => {
    if (!hotelId || !city.trim()) return;
    let off = false;
    api.get<CuratedPackagePage>(curatedPackagePaths.list({ city, size: HOTEL_PACKAGES_SIZE }))
      .then(r => { if (!off) setLoaded({ key, items: packagesForHotel(r.data?.items, hotelId) }); })
      .catch(() => { /* advisory section: hidden on error */ });
    return () => { off = true; };
  }, [hotelId, city, key]);

  const items = loaded && loaded.key === key ? loaded.items : [];
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="hotel-packages-title" className="space-y-3 pt-4">
      <h2 id="hotel-packages-title" className="font-display text-xl font-bold text-on-surface">{t('Bu otelle hazır paketler')}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map(p => (
          <li key={p.id}>
            <Link href={`/paketler/${encodeURIComponent(p.id)}`}
              className={cn(
                'block min-h-11 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 transition-colors',
                'hover:border-primary/60 hover:bg-surface-container-low active:bg-surface-container',
                'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
              )}>
              <span className="block font-semibold text-on-surface">{p.title}</span>
              <span className="mt-1 block text-sm text-on-surface-variant">{nightsText(p.nights, t)} · {creatorText(p, t)}</span>
              <span className="mt-2 flex flex-wrap items-center gap-3 text-xs text-on-surface-variant">
                {packageParts(p).map(part => (
                  <span key={part} className="inline-flex items-center gap-1">
                    <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-primary">{PART_ICON[part]}</span>
                    {t(PART_TEXT[part])}
                  </span>
                ))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { loadRecentHotels } from '@/lib/recent-hotels';
import type { RecentHotel } from '@/lib/recent-hotels';
import { creditText } from '@/lib/hotel-media';
import { useT } from '@/lib/i18n-context';

/** Read after mount so server and client markup match. Renders nothing when empty. Small photo-led cards (HotelPhotoCard look). */
export function RecentHotels() {
  const { t } = useT();
  const [items, setItems] = useState<RecentHotel[]>([]);
  useEffect(() => { void Promise.resolve().then(() => setItems(loadRecentHotels())); }, []);
  if (items.length === 0) return null;
  return (
    <section className="space-y-3" aria-labelledby="recent-hotels-title" data-testid="recent-hotels">
      <h2 id="recent-hotels-title" className="text-lg font-bold text-on-surface">{t('Son baktığınız oteller')}</h2>
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
        {items.map(h => {
          const credit = h.coverUrl ? creditText(h.coverCredit, t) : null;
          return (
            <Link key={h.hotelId} href={`/hotels/${encodeURIComponent(h.hotelId)}`} aria-label={t('Son baktığınız otel: {name}, {city}', { name: h.name, city: h.city })}
              className="group relative block aspect-[4/5] w-44 shrink-0 overflow-hidden rounded-photo bg-surface-container shadow-card transition-transform duration-200 hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0">
              {h.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={h.coverUrl} alt="" loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04] motion-reduce:transition-none" />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center bg-surface-container-high text-outline">
                  <span aria-hidden="true" className="material-symbols-outlined text-5xl">hotel</span>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 space-y-0.5 bg-photo-scrim px-3 pb-2.5 pt-2 text-on-photo">
                <p className="line-clamp-2 text-sm font-bold leading-snug">{h.name}</p>
                <p className="truncate text-xs">{h.city}</p>
                {credit && <p className="truncate text-[10px] leading-4" title={credit ?? undefined} data-testid="cover-credit">{credit}</p>}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

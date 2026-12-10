'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { loadRecentHotels } from '@/lib/recent-hotels';
import type { RecentHotel } from '@/lib/recent-hotels';
import { CoverCredit } from '@/components/CoverCredit';

/** Read after mount so server and client markup match. Renders nothing when empty. */
export function RecentHotels() {
  const [items, setItems] = useState<RecentHotel[]>([]);
  useEffect(() => { void Promise.resolve().then(() => setItems(loadRecentHotels())); }, []);
  if (items.length === 0) return null;
  return (
    <section className="space-y-2" aria-labelledby="recent-hotels-title" data-testid="recent-hotels">
      <h2 id="recent-hotels-title" className="text-sm font-semibold text-on-surface">Son baktığınız oteller</h2>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {items.map(h => (
          <Link key={h.hotelId} href={`/hotels/${encodeURIComponent(h.hotelId)}`} aria-label={`Son baktığınız otel: ${h.name}, ${h.city}`}
            className="w-40 shrink-0 overflow-hidden rounded-xl bg-surface-container-lowest shadow-sm transition-colors hover:bg-surface-container">
            {h.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={h.coverUrl} alt="" className="h-24 w-full object-cover" />
            ) : (
              <div className="flex h-24 w-full items-center justify-center bg-surface-container text-on-surface-variant" aria-hidden="true">
                <span aria-hidden="true" className="material-symbols-outlined">hotel</span>
              </div>
            )}
            {h.coverUrl && <CoverCredit credit={h.coverCredit} className="px-2 pt-1 text-[11px]" />}
            <div className="p-2">
              <p className="truncate text-sm font-medium text-on-surface">{h.name}</p>
              <p className="truncate text-xs text-on-surface-variant">{h.city}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
'use client';

import { cityCountryLine } from '@/lib/country';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { Hotel } from '@/lib/types';
import { hotelCoverUrl } from '@/lib/hotel-media';
import { CoverCredit } from '@/components/CoverCredit';
import { FAVOURITES_EMPTY_TEXT, FAVOURITE_FAILED_MESSAGE, favouriteHotels, favouritesApi } from '@/lib/favourites';
import { FavouriteError, FavouriteHeart } from '@/components/FavouriteHeart';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

export default function FavouritesPage() {
  const [hotels, setHotels] = useState<Hotel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<string[]>([]);
  const [writeError, setWriteError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const favs = (await favouritesApi.list()).data ?? [];
        // Public hotel data only; an id the catalog no longer knows (404) is skipped.
        const loaded = await Promise.all(favs.map(f =>
          api.get<Hotel>(`/api/hotels/${encodeURIComponent(f.hotelId)}`).then(r => r.data, () => null)));
        if (alive) setHotels(favouriteHotels(favs, loaded));
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Favoriler yuklenemedi');
      }
    })();
    return () => { alive = false; };
  }, []);

  async function unfavourite(hotelId: string) {
    const before = hotels;
    setHotels(h => (h ? h.filter(x => x.id !== hotelId) : h));
    setBusyIds(b => [...b, hotelId]);
    try {
      await favouritesApi.remove(hotelId);
      setWriteError(null);
    } catch {
      setHotels(before);
      setWriteError(FAVOURITE_FAILED_MESSAGE);
    } finally {
      setBusyIds(b => b.filter(x => x !== hotelId));
    }
  }

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold tracking-tight text-on-surface">Favorilerim</h2>
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      <FavouriteError message={writeError} onClose={() => setWriteError(null)} />
      {!error && !hotels && <p className="py-12 text-center text-sm text-on-surface-variant">Favoriler yukleniyor...</p>}
      {hotels && hotels.length === 0 && (
        <div className="py-12 text-center">
          <span className="material-symbols-outlined mb-3 block text-5xl text-outline" aria-hidden="true">favorite</span>
          <p className="text-sm text-on-surface-variant">{FAVOURITES_EMPTY_TEXT}</p>
        </div>
      )}
      {hotels && hotels.length > 0 && (
        <ul className="grid gap-space-sm sm:grid-cols-2 lg:grid-cols-3">
          {hotels.map(h => {
            const cover = hotelCoverUrl(API_BASE, h);
            return (
              <li key={h.id} className="relative">
                <FavouriteHeart hotelId={h.id} favourite busy={busyIds.includes(h.id)} onToggle={unfavourite} className="absolute right-2 top-2 z-10" />
                <Link href={`/hotels/${encodeURIComponent(h.id)}`} data-testid="favourite-hotel-card"
                  className="block overflow-hidden rounded-xl bg-surface-container-lowest shadow-sm transition-shadow hover:shadow-md">
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover} alt={h.name} loading="lazy" className="h-40 w-full object-cover" />
                  ) : (
                    <div className="flex h-40 w-full items-center justify-center bg-surface-container">
                      <span className="material-symbols-outlined text-5xl text-outline" aria-hidden="true">hotel</span>
                    </div>
                  )}
                  {cover && <CoverCredit credit={h.coverCredit} className="px-4 pt-1" />}
                  <div className="space-y-1 p-4">
                    <span className="text-sm text-warning" aria-label={`${h.starRating} yildiz`}>{'★'.repeat(h.starRating)}</span>
                    <h3 className="text-base font-semibold text-on-surface">{h.name}</h3>
                    <p className="text-xs text-on-surface-variant">{cityCountryLine(h.city, h.country)}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

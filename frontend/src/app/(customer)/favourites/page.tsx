'use client';

import { cityCountryLine } from '@/lib/country';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Hotel } from '@/lib/types';
import { hotelCoverUrl } from '@/lib/hotel-media';
import { HotelPhotoCard } from '@/components/hotel/HotelPhotoCard';
import { FAVOURITES_EMPTY_TEXT, FAVOURITE_FAILED_MESSAGE, favouriteHotels, favouritesApi } from '@/lib/favourites';
import { FavouriteError, FavouriteHeart } from '@/components/FavouriteHeart';
import { useT } from '@/lib/i18n-context';
import { errorText } from '@/lib/error-text';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

export default function FavouritesPage() {
  const { t, lang } = useT();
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
        if (alive) setError(errorText(e, t, lang, 'Favoriler yüklenemedi'));
      }
    })();
    return () => { alive = false; };
  }, [t, lang]);

  async function unfavourite(hotelId: string) {
    const before = hotels;
    setHotels(h => (h ? h.filter(x => x.id !== hotelId) : h));
    setBusyIds(b => [...b, hotelId]);
    try {
      await favouritesApi.remove(hotelId);
      setWriteError(null);
    } catch {
      setHotels(before);
      setWriteError(t(FAVOURITE_FAILED_MESSAGE));
    } finally {
      setBusyIds(b => b.filter(x => x !== hotelId));
    }
  }

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold tracking-tight text-on-surface">{t('Favorilerim')}</h2>
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      <FavouriteError message={writeError} onClose={() => setWriteError(null)} />
      {!error && !hotels && <p className="py-12 text-center text-sm text-on-surface-variant">{t('Favoriler yükleniyor...')}</p>}
      {hotels && hotels.length === 0 && (
        <div className="py-12 text-center">
          <span className="material-symbols-outlined mb-3 block text-5xl text-outline" aria-hidden="true">favorite</span>
          <p className="text-sm text-on-surface-variant">{t(FAVOURITES_EMPTY_TEXT)}</p>
        </div>
      )}
      {hotels && hotels.length > 0 && (
        <ul className="grid gap-space-md sm:grid-cols-2 lg:grid-cols-3">
          {hotels.map(h => (
            <li key={h.id}>
              <HotelPhotoCard href={`/hotels/${encodeURIComponent(h.id)}`} testId="favourite-hotel-card" name={h.name}
                town={cityCountryLine(h.city, h.country)} coverUrl={hotelCoverUrl(API_BASE, h)} coverCredit={h.coverCredit}
                averageScore={h.averageScore} reviewCount={h.reviewCount} starRating={h.starRating}
                action={<FavouriteHeart hotelId={h.id} favourite busy={busyIds.includes(h.id)} onToggle={unfavourite} />} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
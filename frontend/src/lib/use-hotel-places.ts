'use client';

// z5: one source for every hotel city box (home Tatil, home Otel, /hotels): the places with a hotel on sale, loaded once
// per page load from GET /api/hotels/cities (empty q), offered by citySuggestions when the field is empty.
import { useEffect, useState } from 'react';
import { fetchCityOptions, type PlaceOption } from '@/lib/places';

let cache: Promise<PlaceOption[]> | null = null;

export function useHotelPlaces(): PlaceOption[] {
  const [places, setPlaces] = useState<PlaceOption[]>([]);
  useEffect(() => {
    let live = true;
    cache ??= fetchCityOptions('').catch(() => { cache = null; return []; });
    void cache.then(p => { if (live) setPlaces(p); });
    return () => { live = false; };
  }, []);
  return places;
}

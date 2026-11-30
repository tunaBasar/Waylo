import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { API_URL } from '@/config';
import { hotelCoverUrl } from '@/features/hotels/api';
import type { RecentHotel } from './helpers';
import { loadRecentHotels, saveRecentHotel } from './storage';

/** List for the hotels tab, reloaded whenever the screen gains focus; logout clears the storage. */
export function useRecentHotels(): RecentHotel[] {
  const [items, setItems] = useState<RecentHotel[]>([]);
  // The tab stays mounted under the hotel detail screen: reload on every focus.
  useFocusEffect(useCallback(() => {
    let live = true;
    void loadRecentHotels().then((l) => { if (live) setItems(l); });
    return () => { live = false; };
  }, []));
  return items;
}

type Loaded = { id: string; name: string; city: string; coverMediaId?: string | null; coverCredit?: string | null };

/** Records a view once the hotel has loaded (pass null while loading or not public). */
export function useRecordHotelView(hotel: Loaded | null): void {
  const id = hotel?.id ?? null;
  const name = hotel?.name ?? '';
  const city = hotel?.city ?? '';
  const cover = hotel?.coverMediaId ?? null;
  const credit = hotel?.coverCredit ?? null;
  useEffect(() => {
    if (!id || !name) return;
    void saveRecentHotel({
      hotelId: id, name, city, coverUrl: hotelCoverUrl(API_URL, { id, coverMediaId: cover }), viewedAt: new Date().toISOString(),
      ...(credit ? { coverCredit: credit } : {}),
    });
  }, [id, name, city, cover, credit]);
}

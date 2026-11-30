'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { currentLoginUrl } from '@/lib/surface';
import {
  FAVOURITES_LIMIT_MESSAGE, favouriteLabel, favouritesApi, rememberPendingFavourite, takePendingFavourite, withFavourite,
} from '@/lib/favourites';

/**
 * Favourite hotel ids of the signed-in customer. Guests get an empty set; toggling as a guest remembers the hotel,
 * sends them through the login gate and the favourite is added when they are back signed in.
 */
export function useFavourites() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const userId = user?.id ?? null;
  const [ids, setIds] = useState<string[]>([]);
  const [busyIds, setBusyIds] = useState<string[]>([]);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    (async () => {
      try {
        const res = await favouritesApi.list();
        let next = (res.data ?? []).map(f => f.hotelId);
        const pending = takePendingFavourite(localStorage);
        if (pending) {
          try {
            await favouritesApi.add(pending);
            next = withFavourite(next, pending, true);
          } catch { /* the heart simply stays empty */ }
        }
        if (alive) setIds(next);
      } catch { /* hearts stay empty: favourites are optional on these pages */ }
    })();
    return () => { alive = false; };
  }, [userId]);

  const toggle = useCallback(async (hotelId: string) => {
    if (loading) return; // F78: session not read yet, never bounce a member through /login
    if (!userId) {
      rememberPendingFavourite(localStorage, hotelId);
      router.push(currentLoginUrl());
      return;
    }
    const add = !ids.includes(hotelId);
    setIds(withFavourite(ids, hotelId, add));
    setBusyIds(b => [...b, hotelId]);
    try {
      if (add) await favouritesApi.add(hotelId); else await favouritesApi.remove(hotelId);
    } catch (e) {
      setIds(withFavourite(ids, hotelId, !add));
      const code = (e as { code?: string | null }).code;
      window.alert(code === 'FAVOURITES_LIMIT' ? FAVOURITES_LIMIT_MESSAGE : 'Favori guncellenemedi. Tekrar deneyin.');
    } finally {
      setBusyIds(b => { const i = b.indexOf(hotelId); return i < 0 ? b : [...b.slice(0, i), ...b.slice(i + 1)]; });
    }
  }, [userId, loading, router, ids]);

  return { favouriteIds: ids, busyIds, toggle };
}

interface HeartProps {
  hotelId: string;
  favourite: boolean;
  /** A write for this hotel is still in flight (aria-busy). */
  busy?: boolean;
  onToggle: (hotelId: string) => void;
  className?: string;
}

/** Heart toggle for a hotel. Place it next to (not inside) a link: it stops the click from opening the hotel. */
export function FavouriteHeart({ hotelId, favourite, busy = false, onToggle, className = '' }: HeartProps) {
  return (
    <button type="button" aria-pressed={favourite} aria-busy={busy} aria-label={favouriteLabel(favourite)} data-testid="favourite-heart"
      onClick={e => { e.preventDefault(); e.stopPropagation(); onToggle(hotelId); }}
      className={`flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-lowest/90 shadow-sm ${favourite ? 'text-error' : 'text-on-surface-variant'} ${className}`}>
      <span className="material-symbols-outlined text-[22px]" aria-hidden="true"
        style={{ fontVariationSettings: `'FILL' ${favourite ? 1 : 0}` }}>favorite</span>
    </button>
  );
}

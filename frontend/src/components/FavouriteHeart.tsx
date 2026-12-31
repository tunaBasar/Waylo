'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { withItemName } from '@/lib/a11y-names';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { currentLoginUrl } from '@/lib/surface';
import {
  favouriteErrorText, favouriteLabel, favouritesApi, rememberPendingFavourite, takePendingFavourite, withFavourite,
} from '@/lib/favourites';
import { useT } from '@/lib/i18n-context';

/**
 * Favourite hotel ids of the signed-in customer. Guests get an empty set; toggling as a guest remembers the hotel,
 * sends them through the login gate and the favourite is added when they are back signed in.
 */
export function useFavourites() {
  const { t } = useT();
  const { user, loading } = useAuth();
  const router = useRouter();
  const userId = user?.id ?? null;
  const [ids, setIds] = useState<string[]>([]);
  const [busyIds, setBusyIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const clearError = useCallback(() => setError(null), []);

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
      setError(null);
    } catch (e) {
      setIds(withFavourite(ids, hotelId, !add));
      setError(favouriteErrorText((e as { code?: string | null }).code, t));
    } finally {
      setBusyIds(b => { const i = b.indexOf(hotelId); return i < 0 ? b : [...b.slice(0, i), ...b.slice(i + 1)]; });
    }
  }, [userId, loading, router, ids, t]);

  return { favouriteIds: ids, busyIds, toggle, error, clearError };
}

/** Inline, accessible failure message of a favourite write, with a dismiss button. Renders nothing without a message. */
export function FavouriteError({ message, onClose }: { message: string | null; onClose: () => void }) {
  const { t } = useT();
  if (!message) return null;
  return (
    <p role="alert" data-testid="favourite-error" className="flex items-center justify-between gap-3 rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">
      <span>{message}</span>
      <button type="button" onClick={onClose} className="shrink-0 rounded px-2 py-1 text-xs font-medium underline">{t('Kapat')}</button>
    </p>
  );
}

/** HotelPhotoCard provides the hotel name so a heart on a card says which hotel it belongs to. */
export const HotelNameContext = createContext<string | null>(null);

interface HeartProps {
  hotelId: string;
  /** Hotel name for the accessible name ("Favorilere ekle: Otel"); defaults to the enclosing HotelPhotoCard. */
  hotelName?: string;
  favourite: boolean;
  /** A write for this hotel is still in flight (aria-busy). */
  busy?: boolean;
  onToggle: (hotelId: string) => void;
  className?: string;
}

/** Heart toggle for a hotel. Place it next to (not inside) a link: it stops the click from opening the hotel. */
export function FavouriteHeart({ hotelId, hotelName, favourite, busy = false, onToggle, className = '' }: HeartProps) {
  const cardName = useContext(HotelNameContext);
  const { t } = useT();
  return (
    <button type="button" aria-busy={busy} aria-label={withItemName(t(favouriteLabel(favourite)), hotelName ?? cardName)} data-testid="favourite-heart"
      onClick={e => { e.preventDefault(); e.stopPropagation(); onToggle(hotelId); }}
      className={`flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-lowest/90 shadow-sm ${favourite ? 'text-error' : 'text-on-surface-variant'} ${className}`}>
      <span className="material-symbols-outlined text-[22px]" aria-hidden="true"
        style={{ fontVariationSettings: `'FILL' ${favourite ? 1 : 0}` }}>favorite</span>
    </button>
  );
}

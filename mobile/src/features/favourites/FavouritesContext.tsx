import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { useT } from '@/i18n/LanguageContext';
import { applyFavourite, favouriteErrorText, favouritesApi, takePendingFavourite } from './api';

interface FavouritesState {
  /** Favourite hotel ids, newest first. Empty for guests. */
  ids: string[];
  loading: boolean;
  /** Short error text of the last failed load or toggle, null otherwise. */
  error: string | null;
  isFavourite(hotelId: string): boolean;
  /** Optimistic toggle; rolls back and sets `error` on failure. */
  toggle(hotelId: string): Promise<void>;
  clearError(): void;
}

const Ctx = createContext<FavouritesState | null>(null);

/** Loaded after login, dropped on logout or account switch (own state reset per user id, children stay mounted). */
export function FavouritesProvider({ children }: { children: ReactNode }) {
  const userId = useAuth().user?.id ?? null;
  const { t } = useT();
  const tRef = useRef(t);
  useEffect(() => { tRef.current = t; });
  const [ids, setIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(!!userId);
  const [error, setError] = useState<string | null>(null);
  const idsRef = useRef<string[]>([]);
  const busy = useRef(new Set<string>());
  const userRef = useRef(userId);
  // PERSONA-FIXES 8.1: only this provider's own state is reset on an account change, the children stay mounted.
  const [owner, setOwner] = useState(userId);
  if (owner !== userId) {
    setOwner(userId);
    setIds([]);
    setLoading(!!userId);
    setError(null);
  }
  // Refs follow outside render: the old account's list and pending toggles are dropped.
  useEffect(() => {
    idsRef.current = [];
    busy.current = new Set<string>();
    userRef.current = userId;
  }, [userId]);
  const set = useCallback((next: string[]) => { idsRef.current = next; setIds(next); }, []);

  const toggle = useCallback(async (hotelId: string) => {
    if (!userId || busy.current.has(hotelId)) return;
    const adding = !idsRef.current.includes(hotelId);
    const before = idsRef.current;
    busy.current.add(hotelId);
    setError(null);
    set(applyFavourite(before, hotelId, adding));
    try {
      if (adding) await favouritesApi.add(hotelId); else await favouritesApi.remove(hotelId);
    } catch (e) {
      if (userRef.current !== userId) return; // the account changed meanwhile, its list is gone
      // roll back only this hotel, other toggles may have happened meanwhile
      set(applyFavourite(idsRef.current, hotelId, !adding));
      setError(favouriteErrorText(e as { status?: number; code?: string | null }, adding, tRef.current));
    } finally { busy.current.delete(hotelId); }
  }, [userId, set]);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    favouritesApi.list()
      .then((rows) => {
        if (!alive) return;
        set(rows.map((r) => r.hotelId));
        const pending = takePendingFavourite();
        if (pending && !rows.some((r) => r.hotelId === pending)) void toggle(pending);
      })
      .catch(() => { const t = tRef.current; if (alive) setError(t('Favoriler yüklenemedi.')); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [userId, set, toggle]);

  const isFavourite = useCallback((hotelId: string) => ids.includes(hotelId), [ids]);
  const clearError = useCallback(() => setError(null), []);
  const value = useMemo(() => ({ ids, loading, error, isFavourite, toggle, clearError }), [ids, loading, error, isFavourite, toggle, clearError]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFavourites(): FavouritesState {
  const v = useContext(Ctx);
  if (!v) throw new Error('FavouritesProvider missing');
  return v;
}

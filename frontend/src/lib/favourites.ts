import { api } from './api';
import type { Hotel } from './types';
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** One favourite as the crm-service returns it (newest first). */
export interface FavouriteHotel { hotelId: string; createdAt: string }

export const favouritesEmptyText = (t: TFn = trT) => t('Henüz favori oteliniz yok.');
export const FAVOURITES_EMPTY_TEXT = favouritesEmptyText();
export const favouriteAddLabel = (t: TFn = trT) => t('Favorilere ekle');
export const FAVOURITE_ADD_LABEL = favouriteAddLabel();
export const favouriteRemoveLabel = (t: TFn = trT) => t('Favorilerden çıkar');
export const FAVOURITE_REMOVE_LABEL = favouriteRemoveLabel();
export const favouritesLimitMessage = (t: TFn = trT) => t('En fazla 200 favori otel ekleyebilirsiniz.');
export const FAVOURITES_LIMIT_MESSAGE = favouritesLimitMessage();
export const favouriteFailedMessage = (t: TFn = trT) => t('Favori güncellenemedi. Tekrar deneyin.');
export const FAVOURITE_FAILED_MESSAGE = favouriteFailedMessage();

/** Inline text for a failed favourite write (the API code FAVOURITES_LIMIT has its own message). */
export const favouriteErrorText = (code?: string | null, t: TFn = trT) => (code === 'FAVOURITES_LIMIT' ? favouritesLimitMessage(t) : favouriteFailedMessage(t));

/** Guest clicked a heart: the hotel id waits here across the login redirect and is added after login. */
export const PENDING_FAVOURITE_KEY = 'waylo_pending_favourite';

const enc = encodeURIComponent;

/**
 * Tracks writes that are still in flight so a read started afterwards can wait for them
 * (the heart flips optimistically; opening the favourites list right away must still see the write).
 */
export function createInflightTracker() {
  const pending = new Set<Promise<unknown>>();
  return {
    /** Registers the promise until it settles and returns it unchanged. */
    track<T>(p: Promise<T>): Promise<T> {
      pending.add(p);
      const done = () => { pending.delete(p); };
      p.then(done, done);
      return p;
    },
    /** Resolves once every write registered so far has settled (failures included). */
    async settled(): Promise<void> {
      if (pending.size > 0) await Promise.allSettled([...pending]);
    },
    get size() { return pending.size; },
  };
}

const writes = createInflightTracker();

export const favouritesApi = {
  list: async () => {
    await writes.settled();
    return api.get<FavouriteHotel[]>('/api/favourites/hotels');
  },
  add: (hotelId: string) => writes.track(api.put<unknown>(`/api/favourites/hotels/${enc(hotelId)}`, {})),
  remove: (hotelId: string) => writes.track(api.del(`/api/favourites/hotels/${enc(hotelId)}`)),
};

/** aria-label of the heart: describes the action the click performs. */
export function favouriteLabel(isFavourite: boolean): string {
  return isFavourite ? FAVOURITE_REMOVE_LABEL : FAVOURITE_ADD_LABEL;
}

/** New id list after adding or removing one hotel (input untouched, no duplicates, newest first). */
export function withFavourite(ids: readonly string[], hotelId: string, add: boolean): string[] {
  const rest = ids.filter(id => id !== hotelId);
  return add ? [hotelId, ...rest] : rest;
}

/** Favourite hotels in favourite order; ids the public catalog does not know are silently skipped. */
export function favouriteHotels(favourites: readonly FavouriteHotel[], catalog: ReadonlyArray<Hotel | null | undefined>): Hotel[] {
  const byId = new Map<string, Hotel>();
  for (const h of catalog) if (h) byId.set(h.id, h);
  const out: Hotel[] = [];
  for (const f of favourites) {
    const h = byId.get(f.hotelId);
    if (h && !out.includes(h)) out.push(h);
  }
  return out;
}

type PendingStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function rememberPendingFavourite(store: PendingStore, hotelId: string): void {
  store.setItem(PENDING_FAVOURITE_KEY, hotelId);
}

/** Returns the remembered hotel id once and forgets it. */
export function takePendingFavourite(store: PendingStore): string | null {
  const id = store.getItem(PENDING_FAVOURITE_KEY);
  if (!id) return null;
  store.removeItem(PENDING_FAVOURITE_KEY);
  return id;
}
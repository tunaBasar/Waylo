import { api } from '@/api';

/** One row of GET /api/favourites/hotels (newest first). */
export interface FavouriteHotel { hotelId: string; createdAt: string }

export const FAVOURITES_LIMIT_CODE = 'FAVOURITES_LIMIT';

export const favouritesApi = {
  list: () => api.get<FavouriteHotel[]>('/api/favourites/hotels'),
  add: (hotelId: string) => api.put<void>(`/api/favourites/hotels/${encodeURIComponent(hotelId)}`),
  remove: (hotelId: string) => api.del<void>(`/api/favourites/hotels/${encodeURIComponent(hotelId)}`),
};

/** The id list after turning one favourite on or off (newest first, no duplicates). */
export function applyFavourite(ids: string[], hotelId: string, on: boolean): string[] {
  const rest = ids.filter((i) => i !== hotelId);
  return on ? [hotelId, ...rest] : rest;
}

/** Short Turkish text for a failed toggle. */
export function favouriteErrorText(err: { status?: number; code?: string | null }, adding: boolean): string {
  if (err.code === FAVOURITES_LIMIT_CODE) return 'En fazla 200 favori otel ekleyebilirsiniz.';
  if (err.status === 0) return 'Bağlantı yok. Favori değiştirilemedi.';
  return adding ? 'Favorilere eklenemedi.' : 'Favorilerden çıkarılamadı.';
}

export const favouriteLabel = (isFavourite: boolean) => (isFavourite ? 'Favorilerden çıkar' : 'Favorilere ekle');

/** A favourite a guest tapped before the login detour; applied once after sign-in (memory only). */
let pendingHotelId: string | null = null;
export const setPendingFavourite = (hotelId: string | null) => { pendingHotelId = hotelId; };
export function takePendingFavourite(): string | null { const p = pendingHotelId; pendingHotelId = null; return p; }

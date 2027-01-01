import { api } from '@/api';
import { trT, type TFn } from '@/i18n/i18n';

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
export function favouriteErrorText(err: { status?: number; code?: string | null }, adding: boolean, t: TFn = trT): string {
  if (err.code === FAVOURITES_LIMIT_CODE) return t('En fazla 200 favori otel ekleyebilirsiniz.');
  if (err.status === 0) return t('Bağlantı yok. Favori değiştirilemedi.');
  return adding ? t('Favorilere eklenemedi.') : t('Favorilerden çıkarılamadı.');
}

/** i5: with the hotel's name ("Favorilere ekle: Gümüş Çınar Çankaya") so a list of hearts is not a list of the same button. */
export const favouriteLabel = (isFavourite: boolean, t: TFn = trT, hotelName?: string | null) => {
  const verb = isFavourite ? t('Favorilerden çıkar') : t('Favorilere ekle');
  return hotelName ? `${verb}: ${hotelName}` : verb;
};

/** A favourite a guest tapped before the login detour; applied once after sign-in (memory only). */
let pendingHotelId: string | null = null;
export const setPendingFavourite = (hotelId: string | null) => { pendingHotelId = hotelId; };
export function takePendingFavourite(): string | null { const p = pendingHotelId; pendingHotelId = null; return p; }

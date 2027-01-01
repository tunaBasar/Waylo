import { api } from '@/api';
import { API_URL } from '@/config';
import type { PublicTour, TourCard, tourOrderRequest } from './tours';

/** Public tour reads and the tour order (DECISIONS-3112 8.3). */
export const tourApi = {
  list: (city?: string, page = 0) =>
    api.get<{ items: TourCard[]; page: number; size: number; total: number }>(`/api/tours?page=${page}${city ? `&city=${encodeURIComponent(city)}` : ''}`),
  /** D127: the list with its filters (query from tourSearch tourApiQuery). */
  search: (query: string) => api.get<{ items: TourCard[]; page: number; size: number; total: number }>(`/api/tours?${query}`),
  /** D127: places and departure cities on sale now, for the suggestions. */
  places: () => api.get<{ name: string; tours: number }[]>('/api/tours/places'),
  get: (id: string) => api.get<PublicTour>(`/api/tours/${encodeURIComponent(id)}`),
  order: (body: ReturnType<typeof tourOrderRequest>) => api.post<{ id: string }>('/api/orders/package', body),
};

/** Absolute URL of a public tour photo path ("/api/tours/{id}/photos/{photoId}"), same as the web's tourPhotoSrc. */
export function tourPhotoSrc(path: string | null | undefined): string | null {
  return path ? `${API_URL}${path}` : null;
}

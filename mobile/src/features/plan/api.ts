import { api, type AirportSuggestion, type Branch, type Terminal } from '@/api';

const qs = (q: string, limit: number) => new URLSearchParams({ q: q.trim(), limit: String(limit) }).toString();

/** Lookups of the hotel city for the transport and car steps (all public). */
export const planApi = {
  area: (city: string) => api.get<{ city: string; province: string | null; airports?: string[] }>(`/api/hotels/area?${new URLSearchParams({ city: city.trim() }).toString()}`),
  airports: (city: string) => api.get<AirportSuggestion[]>(`/api/airports/search?${qs(city, 20)}`),
  terminals: (city: string) => api.get<Terminal[]>(`/api/bus-terminals?${qs(city, 50)}`),
  branches: (city: string) => api.get<Branch[]>(`/api/car-branches?${new URLSearchParams({ q: city.trim() }).toString()}`),
};

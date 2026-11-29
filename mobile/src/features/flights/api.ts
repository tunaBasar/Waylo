import { api, type FlightOffer } from '@/api';
import type { FareDay } from './fareStrip';

export const flightsApi = {
  search: (p: { from: string; to: string; date: string }) =>
    api.get<FlightOffer[]>(`/api/flight-offers?${new URLSearchParams({ ...p, adults: '1' }).toString()}`),
  calendar: (p: { from: string; to: string; start: string; days?: number }) =>
    api.get<FareDay[]>(`/api/flight-offers/calendar?${new URLSearchParams({ from: p.from, to: p.to, start: p.start, days: String(p.days ?? 7), adults: '1' }).toString()}`),
  offer: (id: string) => api.get<FlightOffer>(`/api/flight-offers/${encodeURIComponent(id)}`),
};

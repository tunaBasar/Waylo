import { api, ApiError, type FlightOffer } from '@/api';
import type { FareDay } from './fareStrip';
import { clampAdults, flightErrorText } from './passengers';
import type { AvailableSeat } from './seats';
import type { ServiceFee } from './serviceFee';

/** Known flight error codes become Turkish texts; everything else keeps the server message. */
function mapFlightError(e: unknown): never {
  const text = e instanceof ApiError ? flightErrorText(e.code) : null;
  if (text && e instanceof ApiError) throw new ApiError(text, e.status, e.code);
  throw e;
}

export const flightsApi = {
  /** FLIGHT-AGENT 1.2: public flight service fee shown before payment. */
  serviceFee: () => api.get<ServiceFee>('/api/service-fees/FLIGHT'),
  search: (p: { from: string; to: string; date: string; adults?: number }) =>
    api.get<FlightOffer[]>(`/api/flight-offers?${new URLSearchParams({ from: p.from, to: p.to, date: p.date, adults: String(clampAdults(p.adults)) }).toString()}`).catch(mapFlightError),
  calendar: (p: { from: string; to: string; start: string; days?: number; adults?: number }) =>
    api.get<FareDay[]>(`/api/flight-offers/calendar?${new URLSearchParams({ from: p.from, to: p.to, start: p.start, days: String(p.days ?? 7), adults: String(clampAdults(p.adults)) }).toString()}`).catch(mapFlightError),
  offer: (id: string, adults?: number) =>
    api.get<FlightOffer>(`/api/flight-offers/${encodeURIComponent(id)}?adults=${clampAdults(adults)}`).catch(mapFlightError),
  seats: (flightNumber: string) =>
    api.get<AvailableSeat[]>(`/api/seat-inventory/seats/${encodeURIComponent(flightNumber)}/available`),
};

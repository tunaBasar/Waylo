import { api, ApiError, type FlightOffer } from '@/api';
import type { FareDay } from './fareStrip';
import { clampAdults, flightErrorText } from './passengers';
import type { AvailableSeat } from './seats';
import type { ServiceFee } from './serviceFee';
import type { CancelQuote } from './duffel';
import type { OfferSeatMap } from './seatMap';

/** Known flight error codes become Turkish texts; everything else keeps the server message. */
function mapFlightError(e: unknown): never {
  const text = e instanceof ApiError ? flightErrorText(e.code) : null;
  if (text && e instanceof ApiError) throw new ApiError(text, e.status, e.code);
  throw e;
}

/** Search result: the offers plus `partial` (X-Waylo-Partial: a paid supplier did not answer, INTERNAL offers still came back). */
export type FlightSearchResult = FlightOffer[] & { partial?: boolean };

/** Empty search result (no search yet). */
export const noOffers = (): FlightSearchResult => Object.assign([] as FlightOffer[], { partial: false });

const enc = encodeURIComponent;

export const flightsApi = {
  /** Search that also reads X-Waylo-Partial. */
  searchMeta: async (p: { from: string; to: string; date: string; adults?: number }): Promise<FlightSearchResult> => {
    try {
      const qs = new URLSearchParams({ from: p.from, to: p.to, date: p.date, adults: String(clampAdults(p.adults)) }).toString();
      const res = await api.getWithHeader<FlightOffer[]>(`/api/flight-offers?${qs}`, 'X-Waylo-Partial');
      return Object.assign(res.data ?? [], { partial: !!res.header });
    } catch (err) {
      return mapFlightError(err);
    }
  },
  /** Two step cancel of a ticketed DUFFEL item (contract 3.5). */
  cancelQuote: (orderId: string, itemId: string) => api.get<CancelQuote>(`/api/orders/${enc(orderId)}/items/${enc(itemId)}/cancel-quote`),
  confirmCancel: (orderId: string, itemId: string, quoteId: string) => api.post(`/api/orders/${enc(orderId)}/items/${enc(itemId)}/cancel`, { quoteId }),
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
  /** Duffel seat map of an offer (SEAT-MAP-CONTRACT 6.2); `segments: []` = no map from the airline. */
  offerSeatMap: (offerId: string) => api.get<OfferSeatMap>(`/api/flight-offers/${enc(offerId)}/seat-map`),
  /** Every seat of the flight, occupied ones too (SEAT-MAP-CONTRACT.md). */
  allSeats: (flightNumber: string) =>
    api.get<AvailableSeat[]>(`/api/seat-inventory/seats/${encodeURIComponent(flightNumber)}`),
};

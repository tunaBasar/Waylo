import { api, ApiError, type FlightOffer } from '@/api';
import type { FareDay } from './fareStrip';
import { clampAdults, flightErrorText } from './passengers';
import type { AvailableSeat } from './seats';
import type { ServiceFee } from './serviceFee';
import type { CancelQuote } from './duffel';
import type { OfferSeatMap } from './seatMap';
import type { OfferExtras, SearchCabin } from './extras';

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

/** Children and infant ages of a search (FLIGHT-CHILDREN-CONTRACT 1); absent or empty = adults only. */
export type PartyAges = { childAges?: number[]; infantAges?: number[] };

const agesQs = (a: PartyAges | undefined): Record<string, string> => ({
  ...(a?.childAges && a.childAges.length > 0 ? { childAges: a.childAges.join(',') } : {}),
  ...(a?.infantAges && a.infantAges.length > 0 ? { infantAges: a.infantAges.join(',') } : {}),
});

/** Query of a search: adults always, ages when there are any, cabin when given (without it INTERNAL returns every cabin; the planner sends none). */
function searchQs(p: Record<string, string>, adults: number | undefined, cabin: SearchCabin | undefined, ages?: PartyAges): string {
  return new URLSearchParams({ ...p, adults: String(clampAdults(adults)), ...agesQs(ages), ...(cabin ? { cabin } : {}) }).toString();
}

type SearchParams = { from: string; to: string; date: string; adults?: number; cabin?: SearchCabin } & PartyAges;

export const flightsApi = {
  /** Search that also reads X-Waylo-Partial. */
  searchMeta: async (p: SearchParams): Promise<FlightSearchResult> => {
    try {
      const qs = searchQs({ from: p.from, to: p.to, date: p.date }, p.adults, p.cabin, p);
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
  search: (p: SearchParams) =>
    api.get<FlightOffer[]>(`/api/flight-offers?${searchQs({ from: p.from, to: p.to, date: p.date }, p.adults, p.cabin, p)}`).catch(mapFlightError),
  calendar: (p: { from: string; to: string; start: string; days?: number; adults?: number; cabin?: SearchCabin } & PartyAges) =>
    api.get<FareDay[]>(`/api/flight-offers/calendar?${searchQs({ from: p.from, to: p.to, start: p.start, days: String(p.days ?? 7) }, p.adults, p.cabin, p)}`).catch(mapFlightError),
  /** Extra bags of a Duffel offer (DUFFEL-PASSENGERS-BAGS-CONTRACT 2); `bags: []` = none. */
  /** i2-4: the same flight searched again for a dead, used or expired offer (SAME / CHANGED / GONE). */
  again: (offerId: string) => api.get<{ kind: 'SAME' | 'CHANGED' | 'GONE' | 'SHARED'; offer: FlightOffer | null; oldTotal: number | null; newTotal: number | null }>(`/api/flight-offers/${enc(offerId)}/again`),
  /** i2-4 (hog): the flight screen's own offer request (SHARED = keep the offer you have). */
  own: (offerId: string) => api.get<{ kind: 'SAME' | 'CHANGED' | 'GONE' | 'SHARED'; offer: FlightOffer | null; oldTotal: number | null; newTotal: number | null }>(`/api/flight-offers/${enc(offerId)}/own`),
  /** hog 01.01: the city of an airport code for the cart line ('Köln' for CGN), null when unknown or offline. */
  airportCity: (code: string): Promise<string | null> => (/^[A-Z]{3}$/.test(code)
    ? api.get<{ iataCode: string; cityName?: string | null; name: string }[]>(`/api/flight-places?q=${enc(code)}`)
      .then((r) => { const hit = (r ?? []).find((p) => p.iataCode === code); return hit ? (hit.cityName || hit.name) : null; }).catch(() => null)
    : Promise.resolve(null)),
  offerExtras: (offerId: string) => api.get<OfferExtras>(`/api/flight-offers/${enc(offerId)}/extras`),
  offer: (id: string, adults?: number, ages?: PartyAges) =>
    api.get<FlightOffer>(`/api/flight-offers/${encodeURIComponent(id)}?${new URLSearchParams({ adults: String(clampAdults(adults)), ...agesQs(ages) }).toString()}`).catch(mapFlightError),
  seats: (flightNumber: string) =>
    api.get<AvailableSeat[]>(`/api/seat-inventory/seats/${encodeURIComponent(flightNumber)}/available`),
  /** Duffel seat map of an offer (SEAT-MAP-CONTRACT 6.2); `segments: []` = no map from the airline. */
  offerSeatMap: (offerId: string) => api.get<OfferSeatMap>(`/api/flight-offers/${enc(offerId)}/seat-map`),
  /** Every seat of the flight, occupied ones too (SEAT-MAP-CONTRACT.md). */
  allSeats: (flightNumber: string) =>
    api.get<AvailableSeat[]>(`/api/seat-inventory/seats/${encodeURIComponent(flightNumber)}`),
};

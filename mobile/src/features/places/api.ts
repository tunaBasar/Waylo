import { api } from '@/api';
import type { AirportSuggestion, CitySuggestion, Terminal } from '@/api';
import { distinctCities, type Suggestion } from './fold';
import { trT, type TFn } from '@/i18n/i18n';

export const MAX_SUGGESTIONS = 8;
/** z5: an empty hotel city box lists every place with a hotel on sale (server max), most hotels first. */
export const HOTEL_PLACES_ALL = 50;

export const airportTitle = (a: AirportSuggestion) => `${a.name} (${a.iataCode})`;

export function airportToSuggestion(a: AirportSuggestion): Suggestion {
  return { key: a.iataCode, title: airportTitle(a), subtitle: a.city, value: a.iataCode };
}

export function hotelCityToSuggestion(c: CitySuggestion, t: TFn = trT): Suggestion {
  // PERSONA-FIXES 9.6: a district or region row shows where it leads, "Kaş (Antalya)"
  if (c.label) return { key: c.label, title: c.label, subtitle: t('{count} otel', { count: c.hotelCount }), value: c.city, alias: c.label.replace(/\s*\(.*\)$/, '') };
  return { key: c.city, title: c.city, subtitle: t('{count} otel', { count: c.hotelCount }), value: c.city };
}

export function busCitiesToSuggestions(terminals: Pick<Terminal, 'city'>[], t: TFn = trT): Suggestion[] {
  return distinctCities(terminals).map((c) => ({ key: c.city, title: c.city, subtitle: t('{count} terminal', { count: c.count }), value: c.city }));
}

const qs = (q: string, limit: number) => new URLSearchParams({ q: q.trim(), limit: String(limit) }).toString();

export const airportSuggestions = async (q: string): Promise<Suggestion[]> =>
  (await api.get<AirportSuggestion[]>(`/api/airports/search?${qs(q, MAX_SUGGESTIONS)}`)).map(airportToSuggestion);

export interface FlightPlace { iataCode: string; name: string; cityName?: string | null; countryCode?: string | null; type?: string | null }

export function flightPlaceToSuggestion(p: FlightPlace, t: TFn = trT): Suggestion {
  const city = p.type === 'city';
  return {
    key: `${p.type ?? 'airport'}-${p.iataCode}`,
    title: city ? t('{name} (tüm havalimanları, {iataCode})', { name: p.name, iataCode: p.iataCode }) : `${p.name} (${p.iataCode})`,
    ...(p.cityName ? { subtitle: p.cityName } : {}),
    value: p.iataCode,
  };
}

/** DUFFEL-ADAPTER-CONTRACT 2.6: Turkish airports first, then Duffel airports and cities. Falls back to the airport list when the route is not there. */
export const flightPlaceSuggestions = async (q: string, t: TFn = trT): Promise<Suggestion[]> => {
  const text = q.trim().slice(0, 50);
  if (text.length < 2) return [];
  try {
    return (await api.get<FlightPlace[]>(`/api/flight-places?${new URLSearchParams({ q: text }).toString()}`)).map((p) => flightPlaceToSuggestion(p, t));
  } catch {
    return airportSuggestions(q);
  }
};

export const hotelCitySuggestions = async (q: string, t: TFn = trT): Promise<Suggestion[]> =>
  (await api.get<CitySuggestion[]>(`/api/hotels/cities?${qs(q, q.trim() ? MAX_SUGGESTIONS : HOTEL_PLACES_ALL)}`)).map((c) => hotelCityToSuggestion(c, t));

export const busCitySuggestions = async (q: string, t: TFn = trT): Promise<Suggestion[]> =>
  busCitiesToSuggestions(await api.get<Terminal[]>(`/api/bus-terminals?${qs(q, 50)}`), t).slice(0, MAX_SUGGESTIONS);

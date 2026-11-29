import { api } from '@/api';
import type { AirportSuggestion, CitySuggestion, Terminal } from '@/api';
import { distinctCities, type Suggestion } from './fold';

export const MAX_SUGGESTIONS = 8;

export const airportTitle = (a: AirportSuggestion) => `${a.name} (${a.iataCode})`;

export function airportToSuggestion(a: AirportSuggestion): Suggestion {
  return { key: a.iataCode, title: airportTitle(a), subtitle: a.city, value: a.iataCode };
}

export function hotelCityToSuggestion(c: CitySuggestion): Suggestion {
  return { key: c.city, title: c.city, subtitle: `${c.hotelCount} otel`, value: c.city };
}

export function busCitiesToSuggestions(terminals: Pick<Terminal, 'city'>[]): Suggestion[] {
  return distinctCities(terminals).map((c) => ({ key: c.city, title: c.city, subtitle: `${c.count} terminal`, value: c.city }));
}

const qs = (q: string, limit: number) => new URLSearchParams({ q: q.trim(), limit: String(limit) }).toString();

export const airportSuggestions = async (q: string): Promise<Suggestion[]> =>
  (await api.get<AirportSuggestion[]>(`/api/airports/search?${qs(q, MAX_SUGGESTIONS)}`)).map(airportToSuggestion);

export const hotelCitySuggestions = async (q: string): Promise<Suggestion[]> =>
  (await api.get<CitySuggestion[]>(`/api/hotels/cities?${qs(q, MAX_SUGGESTIONS)}`)).map(hotelCityToSuggestion);

export const busCitySuggestions = async (q: string): Promise<Suggestion[]> =>
  busCitiesToSuggestions(await api.get<Terminal[]>(`/api/bus-terminals?${qs(q, 50)}`)).slice(0, MAX_SUGGESTIONS);

import { api } from './api';

/** One selectable place in a typeahead list. `value` is what the search uses (city name or IATA code).
 * `alias` is the district or region typed for a row that leads elsewhere ("Kaş" of "Kaş (Antalya)", PERSONA-FIXES 9.6). */
export interface PlaceOption { key: string; label: string; value: string; alias?: string }

export const MAX_PLACE_ROWS = 8;
export const PLACE_DEBOUNCE_MS = 250;

const TR_MAP: Record<string, string> = { 'İ': 'i', 'I': 'i', 'ı': 'i', 'Ş': 's', 'ş': 's', 'Ğ': 'g', 'ğ': 'g', 'Ü': 'u', 'ü': 'u', 'Ö': 'o', 'ö': 'o', 'Ç': 'c', 'ç': 'c' };

/** Same folding as hotel-service PlaceNames: trim, Turkish letters to ASCII, lower case, strip diacritics. */
export function foldPlace(text: string | null | undefined): string {
  if (!text) return '';
  const mapped = text.trim().replace(/[İIıŞşĞğÜüÖöÇç]/g, ch => TR_MAP[ch] ?? ch);
  return mapped.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** The option whose label or value equals the typed text after folding, or null. */
export function pickExact(text: string, options: PlaceOption[]): PlaceOption | null {
  const t = foldPlace(text);
  if (!t) return null;
  return options.find(o => foldPlace(o.label) === t || foldPlace(o.value) === t || (!!o.alias && foldPlace(o.alias) === t)) ?? null;
}

/** Distinct options by key (a plain city's key is its folded name), first spelling wins, order kept. */
export function distinctPlaces(options: PlaceOption[]): PlaceOption[] {
  const seen = new Set<string>();
  return options.filter(o => {
    const k = o.key;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function airportOption(a: { iataCode: string; name: string }): PlaceOption {
  return { key: a.iataCode, label: `${a.name} (${a.iataCode})`, value: a.iataCode };
}

export function cityOption(city: string): PlaceOption {
  return { key: foldPlace(city), label: city, value: city };
}

/** A row of GET /api/hotels/cities: a district or region with a server label ("Kapadokya (Nevşehir)") keeps it. */
export function hotelCityOption(c: { city: string; label?: string | null }): PlaceOption {
  if (!c.label) return cityOption(c.city);
  return { key: foldPlace(c.label), label: c.label, value: c.city, alias: c.label.replace(/\s*\(.*\)$/, '') };
}

const enc = encodeURIComponent;

/** z5: an empty hotel city box lists every place with a hotel on sale (server max), most hotels first. */
export const HOTEL_PLACES_ALL = 50;

export type PlaceFetcher = (q: string) => Promise<PlaceOption[]>;

export const fetchCityOptions: PlaceFetcher = async q => {
  const res = await api.get<Array<{ city: string; label?: string | null }>>(`/api/hotels/cities?q=${enc(q.trim())}&limit=${q.trim() ? 10 : HOTEL_PLACES_ALL}`);
  return distinctPlaces((res.data ?? []).map(hotelCityOption));
};

export const fetchAirportOptions: PlaceFetcher = async q => {
  const res = await api.get<Array<{ iataCode: string; name: string }>>(`/api/airports/search?q=${enc(q.trim().slice(0, 50))}&limit=10`);
  return (res.data ?? []).map(airportOption);
};

/** DUFFEL-ADAPTER-CONTRACT 2.6: Turkish airports first, then Duffel airports and cities. Falls back to the airport list when the route is not there. */
/** The translator (useT().t); the default keeps the Turkish text (tests load this file without its imports). */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (m, k: string) => (values && k in values ? String(values[k]) : m));

export const flightPlaceFetcher = (t: TFn = fill, lang?: string): PlaceFetcher => async q => {
  const text = q.trim().slice(0, 50);
  if (text.length < 2) return [];
  try {
    const res = await api.get<Array<{ iataCode: string; name: string; cityName?: string | null; countryCode?: string | null; type?: string | null }>>(`/api/flight-places?q=${enc(text)}${lang ? `&lang=${lang}` : ''}`);
    return (res.data ?? []).map(p => {
      const city = p.type === 'city';
      const where = p.countryCode && p.countryCode !== 'TR' && p.cityName && p.cityName !== p.name ? `, ${p.cityName}` : '';
      return { key: `${p.type ?? 'airport'}-${p.iataCode}`, label: city ? t('{name} (tüm havalimanları, {iataCode})', { name: p.name, iataCode: p.iataCode }) : `${p.name} (${p.iataCode})${where}`, value: p.iataCode };
    });
  } catch {
    return fetchAirportOptions(q);
  }
};
export const fetchFlightPlaceOptions: PlaceFetcher = flightPlaceFetcher();

export const fetchBusCityOptions: PlaceFetcher = async q => {
  const res = await api.get<Array<{ city: string }>>(`/api/bus-terminals?q=${enc(q.trim())}&limit=50`);
  return distinctPlaces((res.data ?? []).map(t => cityOption(t.city)));
};

export const fetchBranchOptions: PlaceFetcher = async q => {
  const res = await api.get<Array<{ id: string; name: string; city: string }>>(`/api/car-branches?q=${enc(q.trim())}`);
  return (res.data ?? []).map(b => ({ key: b.id, label: b.name.toLocaleLowerCase('tr').includes((b.city ?? '').toLocaleLowerCase('tr')) ? b.name : `${b.name} (${b.city})`, value: b.id }));
};

/** Selected option if any, else an exact folded match among fresh suggestions (used on submit), else null. */
export async function resolvePlace(text: string, selected: PlaceOption | null, fetcher: PlaceFetcher): Promise<PlaceOption | null> {
  if (selected && foldPlace(selected.label) === foldPlace(text)) return selected;
  if (!text.trim()) return null;
  try {
    return pickExact(text, await fetcher(text));
  } catch {
    return null;
  }
}

/** hog 01.01: the city of an airport code for the cart line ('Köln' for CGN), null when unknown or offline. */
export async function airportCity(code: string): Promise<string | null> {
  if (!/^[A-Z]{3}$/.test(code)) return null;
  try {
    const res = await api.get<Array<{ iataCode: string; cityName?: string | null; name: string }>>(`/api/flight-places?q=${enc(code)}`);
    const hit = (res.data ?? []).find(p => p.iataCode === code);
    return hit ? (hit.cityName || hit.name) : null;
  } catch { return null; }
}

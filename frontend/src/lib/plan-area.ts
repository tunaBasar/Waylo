/** Import-free helpers for the district to province fallback of the transport step (SEARCH-DISCOVERY-CONTRACT 24.2). */

// Import-free t() default (I18N-GLOSSARY: `t: TFn = trT` last).
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

const ASCII_MAP: Record<string, string> = { 'İ': 'I', 'ı': 'i', 'Ş': 'S', 'ş': 's', 'Ğ': 'G', 'ğ': 'g', 'Ü': 'U', 'ü': 'u', 'Ö': 'O', 'ö': 'o', 'Ç': 'C', 'ç': 'c' };

function asciiText(text: string): string {
  return text.replace(/[İıŞşĞğÜüÖöÇç]/g, ch => ASCII_MAP[ch] ?? ch);
}

function fold(text: string | null | undefined): string {
  if (!text) return '';
  return asciiText(text.trim()).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** The province to retry with, only when it is present and differs from the city after folding. */
export function fallbackPlace(city: string, province: string | null | undefined): string | null {
  const p = province?.trim();
  if (!p) return null;
  return fold(p) !== fold(city) ? p : null;
}

export function airportFallbackNote(city: string, province: string, t: TFn = trT): string {
  return t('{city} için {province} havalimanları gösteriliyor.', { city: asciiText(city.trim()), province: asciiText(province.trim()) });
}

/** Note under the destination when the hotel town got an explicit nearest-airport list (24.3). */
export function nearestAirportsNote(city: string, t: TFn = trT): string {
  return t('{city} için en yakın havalimanları gösteriliyor.', { city: city.trim() });
}

/** The airport with this IATA code among the results of `/api/airports/search?q=<code>`, or null. */
export function airportByCode<T extends { iataCode: string }>(found: T[], code: string): T | null {
  const c = code.trim().toUpperCase();
  return found.find(a => a.iataCode.toUpperCase() === c) ?? null;
}

/**
 * Decision order of the flight leg: (1) airports of the hotel city, (2) the nearest list of the area lookup (given
 * order), (3) the airports of the province. The note is null for the city hit and for nothing found.
 */
export function airportDecision<T>(
  city: string,
  cityList: T[],
  nearestList: T[],
  province: string | null,
  provinceList: T[],
  t: TFn = trT,
): { list: T[]; note: string | null } {
  if (cityList.length > 0) return { list: cityList, note: null };
  if (nearestList.length > 0) return { list: nearestList, note: nearestAirportsNote(city, t) };
  if (province && provinceList.length > 0) return { list: provinceList, note: airportFallbackNote(city, province, t) };
  return { list: cityList, note: null };
}

export function terminalFallbackNote(city: string, province: string, t: TFn = trT): string {
  return t('{city} için {province} otogarları gösteriliyor.', { city: asciiText(city.trim()), province: asciiText(province.trim()) });
}
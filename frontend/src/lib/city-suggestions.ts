import { POPULAR_CITIES } from './home';
import { cityOption, foldPlace, type PlaceOption } from './places';

/**
 * i4-cift 01.01.2027: what the empty city box offers on focus: the cities of the last searches first, then (z5) every
 * place with a hotel on sale from GET /api/hotels/cities (most hotels first, districts and the Kapadokya region with their
 * label), each once. Until that list arrives the popular cities of the home page stand in.
 */
export function citySuggestions(recentCities: readonly string[], places: readonly PlaceOption[] = [], max = 60): PlaceOption[] {
  const seen = new Set<string>();
  const out: PlaceOption[] = [];
  const fallback = places.length ? [] : POPULAR_CITIES.map(p => cityOption(p.value));
  for (const o of [...recentCities.map(c => cityOption((c ?? '').trim())), ...places, ...fallback]) {
    const key = foldPlace(o.label);
    if (!o.value.trim() || seen.has(key)) continue;
    seen.add(key);
    out.push(o);
    if (out.length >= max) break;
  }
  return out;
}

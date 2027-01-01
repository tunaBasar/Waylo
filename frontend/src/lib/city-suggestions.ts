import { POPULAR_CITIES } from './home';
import { cityOption, foldPlace, type PlaceOption } from './places';

/**
 * i4-cift 01.01.2027: what the empty city box offers on focus: the cities of the last searches first, then the popular
 * cities (the ones the home page shows with hotels), each once.
 */
export function citySuggestions(recentCities: readonly string[], max = 8): PlaceOption[] {
  const seen = new Set<string>();
  const out: PlaceOption[] = [];
  for (const c of [...recentCities, ...POPULAR_CITIES.map(p => p.value)]) {
    const name = (c ?? '').trim();
    const key = foldPlace(name);
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(cityOption(name));
    if (out.length >= max) break;
  }
  return out;
}

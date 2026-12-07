// City choice of the cars tab (SEARCH-DISCOVERY-CONTRACT.md section 26). Pure, no I/O.
import { distinctCities, fold, pickExact, type Suggestion } from '@/features/places/fold';

/** Typeahead rows: cities whose folded name starts with the folded text first, then the ones that contain it. */
export function branchCitySuggestions(branches: { city: string }[], text: string): Suggestion[] {
  const q = fold(text);
  if (!q) return [];
  const counts = distinctCities(branches);
  const hits = counts.filter((c) => fold(c.city).includes(q));
  hits.sort((a, b) => Number(!fold(a.city).startsWith(q)) - Number(!fold(b.city).startsWith(q)) || a.city.localeCompare(b.city, 'tr'));
  return hits.map((c) => ({ key: c.city, title: c.city, value: c.city, subtitle: c.count === 1 ? '1 şube' : `${c.count} şube` }));
}

/** The branch city the text means (folded exact match), or null. */
export function resolveBranchCity(branches: { city: string }[], text: string): string | null {
  return pickExact(text, branchCitySuggestions(branches, text))?.value ?? null;
}

/** Branches of one city (folded compare), in the given order. */
export function branchesOfCity<T extends { city: string }>(branches: T[], city: string): T[] {
  const f = fold(city);
  return f ? branches.filter((b) => fold(b.city) === f) : [];
}

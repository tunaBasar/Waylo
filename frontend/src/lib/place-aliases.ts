/**
 * Place aliases (SEARCH-DISCOVERY-CONTRACT.md 19, flight-seat-inventory PlaceAliases): "Kapadokya" leads to Nevşehir
 * and Kayseri, "Köln" to Cologne. The flight box gets them through /api/flight-places; the bus and hotel boxes ask
 * GET /api/place-aliases and put the alias rows first. Twin: mobile/src/features/places/placeAliases.ts.
 */
import { api } from './api';
import { distinctPlaces, foldPlace, type PlaceFetcher, type PlaceOption } from './places';

export interface AliasHit { alias: string; cities: string[]; airports: string[]; reason?: string | null }

/** One row per city of a hit: label "Kapadokya (Nevşehir)", value the city, alias the typed name. */
export function aliasOptions(hits: AliasHit[]): PlaceOption[] {
  const out: PlaceOption[] = [];
  for (const h of hits) {
    for (const city of h.cities ?? []) {
      if (foldPlace(city) === foldPlace(h.alias)) continue;
      out.push({ key: foldPlace(city), label: `${h.alias} (${city})`, value: city, alias: h.alias });
    }
  }
  return out;
}

export async function aliasCityOptions(q: string, lang?: string): Promise<PlaceOption[]> {
  const text = q.trim().slice(0, 50);
  if (text.length < 2) return [];
  try {
    const res = await api.get<AliasHit[]>(`/api/place-aliases?q=${encodeURIComponent(text)}${lang ? `&lang=${lang}` : ''}`);
    return aliasOptions(res.data ?? []);
  } catch {
    return [];
  }
}

/** The normal fetcher plus alias rows in front. An alias city is kept only when the normal fetcher knows it
 * (bus: a terminal there, hotels: a hotel there), so "Köln" never shows in the bus box. */
export function withAliases(fetcher: PlaceFetcher, lang?: string): PlaceFetcher {
  return async q => {
    const [aliases, normal] = await Promise.all([aliasCityOptions(q, lang), fetcher(q)]);
    const checked = await Promise.all(aliases.slice(0, 4).map(async a => {
      const rows = await fetcher(a.value).catch(() => [] as PlaceOption[]);
      return rows.some(r => foldPlace(r.value) === foldPlace(a.value)) ? a : null;
    }));
    return distinctPlaces([...checked.filter((a): a is PlaceOption => !!a), ...normal]);
  };
}

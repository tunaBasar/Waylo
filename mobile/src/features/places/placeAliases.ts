/**
 * Place aliases (SEARCH-DISCOVERY-CONTRACT.md 19): "Kapadokya" leads to Nevşehir and Kayseri. Twin of the web's
 * lib/place-aliases.ts. The flight box gets the table through /api/flight-places already.
 */
import { api } from '@/api';
import { fold, type Suggestion } from './fold';

export interface AliasHit { alias: string; cities: string[]; airports: string[]; reason?: string | null }

/** One row per city of a hit: title "Kapadokya (Nevşehir)", value the city, alias the typed name. */
export function aliasSuggestions(hits: AliasHit[]): Suggestion[] {
  const out: Suggestion[] = [];
  for (const h of hits) {
    for (const city of h.cities ?? []) {
      if (fold(city) === fold(h.alias)) continue;
      out.push({ key: `alias-${fold(city)}`, title: `${h.alias} (${city})`, value: city, alias: h.alias });
    }
  }
  return out;
}

export async function aliasCitySuggestions(q: string, lang?: string): Promise<Suggestion[]> {
  const text = q.trim().slice(0, 50);
  if (text.length < 2) return [];
  try {
    const params = new URLSearchParams({ q: text, ...(lang ? { lang } : {}) }).toString();
    return aliasSuggestions(await api.get<AliasHit[]>(`/api/place-aliases?${params}`));
  } catch {
    return [];
  }
}

/** The normal list plus alias rows in front; an alias city stays only when the normal list knows it (a bus terminal). */
export function withAliases(fetcher: (q: string) => Promise<Suggestion[]>, lang?: string) {
  return async (q: string): Promise<Suggestion[]> => {
    const [aliases, normal] = await Promise.all([aliasCitySuggestions(q, lang), fetcher(q)]);
    const checked = await Promise.all(aliases.slice(0, 4).map(async (a) => {
      const rows = await fetcher(a.value).catch(() => [] as Suggestion[]);
      return rows.some((r) => fold(r.value) === fold(a.value)) ? a : null;
    }));
    const seen = new Set<string>();
    return [...checked.filter((a): a is Suggestion => !!a), ...normal].filter((s) => {
      const k = fold(s.value);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
}

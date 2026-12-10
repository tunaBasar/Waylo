import type { Suggestion } from '@/features/places/fold';

/** Recent places per place-field kind (device only, cleared on logout). Kinds never mix: a hotel city is not an airport. */
export type PlaceKind = 'hotelCity' | 'airport' | 'busCity' | 'carCity';
export type RecentPlaces = Record<PlaceKind, Suggestion[]>;

export const MAX_RECENT_PLACES = 5;
const KINDS: PlaceKind[] = ['hotelCity', 'airport', 'busCity', 'carCity'];
export const emptyPlaces = (): RecentPlaces => ({ hotelCity: [], airport: [], busCity: [], carCity: [] });

/** Newest first, the same place (by value) moves to the front, at most MAX_RECENT_PLACES. */
export function addRecentPlace(list: Suggestion[], place: Suggestion): Suggestion[] {
  const entry: Suggestion = { key: place.key, title: place.title, value: place.value, ...(place.subtitle ? { subtitle: place.subtitle } : {}) };
  return [entry, ...list.filter((p) => p.value !== place.value)].slice(0, MAX_RECENT_PLACES);
}

const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
function place(v: unknown): Suggestion | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  if (!str(o.key) || !str(o.title) || !str(o.value)) return null;
  return { key: o.key, title: o.title, value: o.value, ...(str(o.subtitle) ? { subtitle: o.subtitle } : {}) };
}

/** Malformed storage is treated as empty; bad entries are skipped. */
export function parseRecentPlaces(raw: string | null | undefined): RecentPlaces {
  const out = emptyPlaces();
  if (!raw) return out;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return out;
    for (const k of KINDS) {
      const list = (v as Record<string, unknown>)[k];
      if (Array.isArray(list)) out[k] = list.map(place).filter((p): p is Suggestion => p !== null).slice(0, MAX_RECENT_PLACES);
    }
    return out;
  } catch { return out; }
}

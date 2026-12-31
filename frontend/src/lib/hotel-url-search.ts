export interface UrlStayQuery {
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
  childrenAges: number[];
}

/**
 * Decides which search runs when /hotels loads. A city in the URL always filters the list:
 * with dates the parsed stay is used, without dates a one-night default stay (today, tomorrow)
 * for one room and one adult. No city means no search. A party of the URL without dates (`urlParty`) is kept
 * (PERSONA-FIXES 9.1: the children of the home search reach /hotels).
 */
export function urlSearchTarget(
  cityParam: string | null,
  parsed: UrlStayQuery | null,
  defaults: { checkIn: string; checkOut: string; rooms?: number; adults?: number; childrenAges?: number[] },
): { city: string; query: UrlStayQuery } | null {
  const city = (cityParam ?? '').trim();
  if (!city) return null;
  const query = parsed ?? { checkIn: defaults.checkIn, checkOut: defaults.checkOut, rooms: defaults.rooms ?? 1, adults: defaults.adults ?? 1, childrenAges: defaults.childrenAges ?? [] };
  return { city, query };
}

/** Rooms, adults and child ages of a URL without dates (missing or not a number: left out). */
export function urlParty(params: { get(k: string): string | null; getAll(k: string): string[] }): { rooms?: number; adults?: number; childrenAges?: number[] } {
  const num = (k: string) => { const v = params.get(k); const n = v === null ? NaN : Number(v); return Number.isInteger(n) ? n : undefined; };
  const rooms = num('rooms'), adults = num('adults');
  const childrenAges = params.getAll('childrenAges').map(Number).filter(n => Number.isInteger(n));
  return { ...(rooms !== undefined ? { rooms } : {}), ...(adults !== undefined ? { adults } : {}), ...(childrenAges.length ? { childrenAges } : {}) };
}

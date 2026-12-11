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
 * for one room and one adult. No city means no search.
 */
export function urlSearchTarget(
  cityParam: string | null,
  parsed: UrlStayQuery | null,
  defaults: { checkIn: string; checkOut: string },
): { city: string; query: UrlStayQuery } | null {
  const city = (cityParam ?? '').trim();
  if (!city) return null;
  const query = parsed ?? { checkIn: defaults.checkIn, checkOut: defaults.checkOut, rooms: 1, adults: 1, childrenAges: [] };
  return { city, query };
}

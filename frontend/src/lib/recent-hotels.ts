// Recently viewed hotels (SEARCH-DISCOVERY-CONTRACT.md section 13): client-only, newest first, max 10,
// de-duplicated by hotelId. No prices, nothing personal.

export const RECENT_HOTELS_KEY = 'waylo.recentHotels.v1';
export const RECENT_HOTELS_MAX = 10;

export interface RecentHotel {
  hotelId: string; name: string; city: string; coverUrl: string | null; viewedAt: string;
  /** Photo credit of the cover (absent in entries stored before credits existed). */
  coverCredit?: string | null;
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

function valid(v: unknown): v is RecentHotel {
  const e = v as RecentHotel | null;
  return !!e && typeof e === 'object' && isStr(e.hotelId) && isStr(e.name) && typeof e.city === 'string'
    && (e.coverUrl === null || typeof e.coverUrl === 'string') && isStr(e.viewedAt)
    && (e.coverCredit === undefined || e.coverCredit === null || typeof e.coverCredit === 'string');
}

/** Puts the entry first, drops an older entry of the same hotel, keeps at most 10. */
export function addRecentHotel(list: RecentHotel[], entry: RecentHotel): RecentHotel[] {
  return [entry, ...list.filter(e => e.hotelId !== entry.hotelId)].slice(0, RECENT_HOTELS_MAX);
}

/** Malformed storage is treated as empty; malformed entries are skipped. */
export function parseRecentHotels(raw: string | null | undefined): RecentHotel[] {
  if (!raw) return [];
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(data)) return [];
  const out: RecentHotel[] = [];
  for (const item of data) {
    if (!valid(item) || out.some(e => e.hotelId === item.hotelId)) continue;
    out.push({
      hotelId: item.hotelId, name: item.name, city: item.city, coverUrl: item.coverUrl, viewedAt: item.viewedAt,
      ...(item.coverCredit ? { coverCredit: item.coverCredit } : {}),
    });
    if (out.length >= RECENT_HOTELS_MAX) break;
  }
  return out;
}

function storage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}

export function loadRecentHotels(): RecentHotel[] {
  try { return parseRecentHotels(storage()?.getItem(RECENT_HOTELS_KEY)); } catch { return []; }
}

export function recordRecentHotel(hotel: { id: string; name: string; city: string; coverUrl: string | null; coverCredit?: string | null }): RecentHotel[] {
  const next = addRecentHotel(loadRecentHotels(), {
    hotelId: hotel.id, name: hotel.name, city: hotel.city, coverUrl: hotel.coverUrl, viewedAt: new Date().toISOString(),
    ...(hotel.coverCredit ? { coverCredit: hotel.coverCredit } : {}),
  });
  try { storage()?.setItem(RECENT_HOTELS_KEY, JSON.stringify(next)); } catch { /* blocked storage: skip */ }
  return next;
}

/** Logout: shared devices must not keep the previous user's history. */
export function clearRecentHotels(): void {
  try { storage()?.removeItem(RECENT_HOTELS_KEY); } catch { /* blocked storage: nothing to clear */ }
}

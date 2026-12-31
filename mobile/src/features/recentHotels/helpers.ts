/** Recently viewed hotels: device only, no prices, nothing personal. */
import { trT, type TFn } from '@/i18n/i18n';
export const MAX_RECENT_HOTELS = 10;

export type RecentHotel = {
  hotelId: string; name: string; city: string; coverUrl: string | null; viewedAt: string;
  /** Photo credit of the cover; entries stored before credits existed have none. */
  coverCredit?: string | null;
};

/** Puts the view at the front, drops an older entry of the same hotel and keeps at most 10. */
export function addRecentHotel(list: RecentHotel[], entry: RecentHotel): RecentHotel[] {
  return [entry, ...list.filter((e) => e.hotelId !== entry.hotelId)].slice(0, MAX_RECENT_HOTELS);
}

/** Malformed storage gives an empty list; bad items are skipped; duplicates and overflow are trimmed. */
export function parseRecentHotels(raw: string | null | undefined): RecentHotel[] {
  if (!raw) return [];
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(v)) return [];
  const out: RecentHotel[] = [];
  const seen = new Set<string>();
  for (const i of v) {
    if (!i || typeof i !== 'object') continue;
    const o = i as Record<string, unknown>;
    if (typeof o.hotelId !== 'string' || !o.hotelId || typeof o.name !== 'string' || !o.name || typeof o.city !== 'string') continue;
    if (seen.has(o.hotelId)) continue;
    seen.add(o.hotelId);
    out.push({
      hotelId: o.hotelId,
      name: o.name,
      city: o.city,
      coverUrl: typeof o.coverUrl === 'string' && o.coverUrl ? o.coverUrl : null,
      viewedAt: typeof o.viewedAt === 'string' ? o.viewedAt : '',
      ...(typeof o.coverCredit === 'string' && o.coverCredit ? { coverCredit: o.coverCredit } : {}),
    });
    if (out.length >= MAX_RECENT_HOTELS) break;
  }
  return out;
}

export const recentHotelLabel = (e: RecentHotel, t: TFn = trT): string => t('Son baktığınız otel: {name}, {city}', { name: e.name, city: e.city });

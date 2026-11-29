/** Share a hotel page: pure helpers plus the navigator.share / clipboard / manual fallback chain. */

export interface ShareData { title: string; text: string; url: string }
export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'manual';

export const COPIED_MESSAGE = 'Baglanti kopyalandi';
export const COPIED_VISIBLE_MS = 4000;

/** Stable public hotel page: no dates, no personal data. */
export function hotelSharePath(hotelId: string): string {
  return `/hotels/${encodeURIComponent(hotelId)}`;
}

export function hotelShareUrl(origin: string, hotelId: string): string {
  return `${origin.replace(/\/+$/, '')}${hotelSharePath(hotelId)}`;
}

export function hotelShareData(origin: string, hotel: { id: string; name: string; city?: string | null }): ShareData {
  const title = [hotel.name, hotel.city].map(v => (v ?? '').trim()).filter(Boolean).join(', ');
  return { title, text: title, url: hotelShareUrl(origin, hotel.id) };
}

export interface ShareEnv {
  share?: (data: ShareData) => Promise<void>;
  writeText?: (text: string) => Promise<void>;
}

/**
 * navigator.share when available (a dismissed sheet is "cancelled", not an error), otherwise copy the URL,
 * and when both are unavailable or fail return "manual" so the caller shows the URL for hand copying.
 */
export async function shareOrCopy(env: ShareEnv, data: ShareData): Promise<ShareOutcome> {
  if (env.share) {
    try {
      await env.share(data);
      return 'shared';
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return 'cancelled';
      /* share failed for another reason: fall through to the clipboard */
    }
  }
  if (env.writeText) {
    try {
      await env.writeText(data.url);
      return 'copied';
    } catch { /* fall through to manual */ }
  }
  return 'manual';
}

/** The real browser environment (client side only). */
export function browserShareEnv(): ShareEnv {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  return {
    share: nav && typeof nav.share === 'function' ? (d) => nav.share(d) : undefined,
    writeText: nav?.clipboard && typeof nav.clipboard.writeText === 'function' ? (t) => nav.clipboard.writeText(t) : undefined,
  };
}

/** Pure helpers of the hotel share button. `webUrl` comes from `WEB_URL` in `src/config.ts`. */

/** Base URL without trailing slashes, or null when it is not configured (or not an http(s) URL). */
export function normalizeWebUrl(webUrl: string | undefined | null): string | null {
  const v = (webUrl ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\/\S+$/i.test(v) ? v : null;
}

/** Sharing is offered only when a real web URL is configured: never share a link that does not open. */
export function canShareHotel(webUrl: string | undefined | null): boolean {
  return normalizeWebUrl(webUrl) !== null;
}

/** Stable public hotel page, no dates and no personal data. */
export function hotelShareUrl(webUrl: string | undefined | null, hotelId: string): string | null {
  const base = normalizeWebUrl(webUrl);
  return base && hotelId ? `${base}/hotels/${encodeURIComponent(hotelId)}` : null;
}

/** "{name}, {city}\n{url}", or null when sharing is not possible. */
export function hotelShareMessage(webUrl: string | undefined | null, hotel: { id: string; name: string; city?: string | null }): string | null {
  const url = hotelShareUrl(webUrl, hotel.id);
  if (!url) return null;
  const title = [hotel.name, hotel.city].map((v) => (v ?? '').trim()).filter(Boolean).join(', ');
  return `${title}\n${url}`;
}

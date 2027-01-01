import { api, ApiError, type ApiEnvelope, type Availability, type CalendarDay, type Hotel, type HotelDiscoveryItem, type Quote, type StayQuery } from '@/api';
import { fetchGetWithTimeout, SERVICE_UNAVAILABLE_MESSAGE } from '@/api/client';
import { API_URL } from '@/config';

export type DiscoverSort = 'price' | 'rating' | 'stars';
export interface DiscoverQuery { city?: string; adults: number; page: number; size: number; sort: DiscoverSort; from?: string; days?: number; maxPrice?: number; childrenAges?: number[]; rooms?: number; amenities?: string[] }
export interface DiscoverPage { items: HotelDiscoveryItem[]; total: number | null }

export function discoverQueryString(q: DiscoverQuery): string {
  const params = new URLSearchParams();
  if (q.city) params.set('city', q.city);
  params.set('adults', String(q.adults));
  params.set('page', String(q.page));
  params.set('size', String(q.size));
  params.set('sort', q.sort);
  if (q.from) params.set('from', q.from);
  if (q.days) params.set('days', String(q.days));
  if (q.maxPrice) params.set('maxPrice', String(q.maxPrice));
  // PERSONA-FIXES 13.4: the whole group spread over `rooms` rooms; one room (the default) stays out of the address.
  if (q.rooms && q.rooms > 1) params.set('rooms', String(q.rooms));
  // D115 family plans: children (and lap infants) only when there are any.
  (q.childrenAges ?? []).forEach((a) => params.append('childrenAges', String(a)));
  // D123 5.4: every chosen amenity must be there.
  if (q.amenities?.length) params.set('amenities', q.amenities.join(','));
  return params.toString();
}

/** Calendar query; childrenAges (D115 family plans) only when there are any, so the adult-only string stays the same. */
export function calendarQueryString(q: { from: string; days: number; adults: number; childrenAges?: number[]; rooms?: number }): string {
  const p = new URLSearchParams({ from: q.from, days: String(q.days), adults: String(q.adults), rooms: String(q.rooms ?? 1) });
  (q.childrenAges ?? []).forEach((a) => p.append('childrenAges', String(a)));
  return p.toString();
}

/** X-Total-Count as a number, null when absent or malformed (the header may not be exposed cross-origin). */
export function totalFromHeader(v: string | null | undefined): number | null {
  if (!v || !/^\d{1,9}$/.test(v.trim())) return null;
  return Number(v.trim());
}

/** Public discover call: needs the X-Total-Count header, which the shared client does not expose. */
export async function discoverHotels(q: DiscoverQuery, fetchImpl: typeof fetch = (...a) => fetch(...a), timeoutMs?: number): Promise<DiscoverPage> {
  let res: Response;
  try { res = await fetchGetWithTimeout(fetchImpl, `${API_URL.replace(/\/+$/, '')}/api/hotels/discover?${discoverQueryString(q)}`, {}, timeoutMs); }
  catch (e) { if (e instanceof ApiError) throw e; throw new ApiError('Sunucuya bağlanılamıyor. Bağlantınızı kontrol edin.', 0, 'NETWORK'); }
  const body = (await res.json().catch(() => null)) as (Partial<ApiEnvelope<HotelDiscoveryItem[]>> & { error?: string }) | null;
  if (!res.ok || !body || body.success === false) {
    if ((body?.code ?? body?.error) === 'SERVICE_UNAVAILABLE' || ((res.status === 502 || res.status === 503 || res.status === 504) && !body?.message)) throw new ApiError(SERVICE_UNAVAILABLE_MESSAGE, res.status, 'SERVICE_UNAVAILABLE');
    throw new ApiError(body?.message || `HTTP ${res.status}`, res.status, body?.code ?? body?.error ?? null);
  }
  return { items: body.data ?? [], total: totalFromHeader(res.headers.get('X-Total-Count')) };
}

export function stayQueryString(q: StayQuery): string {
  const p = new URLSearchParams({ checkIn: q.checkIn, checkOut: q.checkOut, rooms: String(q.rooms), adults: String(q.adults) });
  q.childrenAges.forEach((a) => p.append('childrenAges', String(a)));
  return p.toString();
}

export type HotelResult = { kind: 'ok'; hotel: Hotel } | { kind: 'notPublic' };

/** 404 on the hotel detail means the hotel is not published (or gone): a state, not an error. */
export async function getHotelOrNotPublic(id: string): Promise<HotelResult> {
  try { return { kind: 'ok', hotel: await hotelsApi.get(id) }; }
  catch (e) {
    if (typeof e === 'object' && e !== null && (e as { status?: number }).status === 404) return { kind: 'notPublic' };
    throw e;
  }
}

export type HotelPhoto = { id: string; caption: string | null; sortOrder: number; width: number; height: number; credit?: string | null };

export function photoUrl(baseUrl: string, hotelId: string, mediaId: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/api/hotels/${encodeURIComponent(hotelId)}/media/${encodeURIComponent(mediaId)}`;
}

/** Cover photo url of a search result, or null when the hotel has no approved photo. */
export function hotelCoverUrl(baseUrl: string, hotel: { id: string; coverMediaId?: string | null }): string | null {
  return hotel.coverMediaId ? photoUrl(baseUrl, hotel.id, hotel.coverMediaId) : null;
}

/** One-line photo credit "Fotoğraf: …" without doubling the prefix; null without a credit. */
export function creditLine(credit: string | null | undefined, t: (text: string, values?: Readonly<Record<string, string | number>>) => string
  = (text, values) => text.replace('{credit}', String(values?.credit ?? ''))): string | null {
  const c = (credit ?? '').trim().replace(/^Foto[gğ]raf:\s*/i, '').trim();
  return c ? t('Fotoğraf: {credit}', { credit: c }) : null;
}

/** width / height, falling back to 4:3 when either is missing or not positive. */
export function photoAspect(width: number, height: number): number {
  return width > 0 && height > 0 ? width / height : 4 / 3;
}

export const hotelsApi = {
  photos: (id: string) => api.get<HotelPhoto[]>(`/api/hotels/${encodeURIComponent(id)}/media`),
  search: (q: StayQuery, city?: string, amenities: string[] = []) =>
    api.get<Hotel[]>(`/api/hotels/search?${stayQueryString(q)}${city ? `&city=${encodeURIComponent(city)}` : ''}${amenities.length ? `&amenities=${encodeURIComponent(amenities.join(','))}` : ''}`),
  get: (id: string) => api.get<Hotel>(`/api/hotels/${encodeURIComponent(id)}`),
  /** Public tourism operation certificate number of a published hotel, null when there is none (or it cannot be read). */
  certificateNumber: (id: string) =>
    api.get<{ number: string | null }>(`/api/hotels/${encodeURIComponent(id)}/tourism-certificate`)
      .then((r) => r?.number ?? null).catch(() => null),
  availability: (id: string, q: StayQuery) =>
    api.get<Availability>(`/api/hotels/${encodeURIComponent(id)}/availability?${stayQueryString(q)}`),
  createQuote: (body: { hotelId: string; roomTypeId: string; ratePlanId: string } & StayQuery) => api.post<Quote>('/api/quotes', body),
  calendar: (id: string, q: { from: string; days: number; adults: number; childrenAges?: number[]; rooms?: number }) =>
    api.get<CalendarDay[]>(`/api/hotels/${encodeURIComponent(id)}/calendar?${calendarQueryString(q)}`),
  getQuote: (id: string) => api.get<Quote>(`/api/quotes/${encodeURIComponent(id)}`),
  orderFromQuote: (quoteId: string, promoCode?: string) =>
    api.post<{ id: string; items?: { id: string; vertical: string }[] }>('/api/orders/hotel', { quoteId, notes: null, ...(promoCode ? { promoCode } : {}) }),
};

/**
 * Pure helpers of the hotel maps (HOTEL-MAP-CONTRACT). Same logic as mobile/src/features/hotel/map.ts; keep the two in step.
 * No imports, so test/hotel-map.test.mjs can transpile this file on its own.
 */

export interface LatLon { latitude: number; longitude: number }
export interface MaybeCoords { latitude?: number | null; longitude?: number | null }
export interface MapBounds { minLat: number; maxLat: number; minLon: number; maxLon: number }
export interface Nightly { amount: number; currency: string }
export type MapPlatform = 'ios' | 'android' | 'web';

/** Street-level zoom of the hotel page preview (contract 3). */
export const STREET_ZOOM = 15;
/** Padding of the fit to all pins (contract 4). */
export const FIT_PADDING = 48;

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Both finite, in range and not both 0 (contract 1). */
export function isPinnable(h: MaybeCoords | null | undefined): boolean {
  if (!h) return false;
  const { latitude: lat, longitude: lon } = h;
  if (!finite(lat) || !finite(lon)) return false;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return false;
  return !(lat === 0 && lon === 0);
}

/** The pin point of a pinnable hotel, null otherwise. */
export function pinPoint(h: MaybeCoords | null | undefined): LatLon | null {
  return h && isPinnable(h) ? { latitude: h.latitude as number, longitude: h.longitude as number } : null;
}

/** Hotels that can be pinned, in their order. */
export function pinnable<T extends MaybeCoords>(items: T[]): T[] {
  return items.filter((h) => isPinnable(h));
}

/** Box around all points, null without points. */
export function pinBounds(points: LatLon[]): MapBounds | null {
  if (points.length === 0) return null;
  let minLat = points[0].latitude; let maxLat = minLat;
  let minLon = points[0].longitude; let maxLon = minLon;
  for (const p of points) {
    minLat = Math.min(minLat, p.latitude); maxLat = Math.max(maxLat, p.latitude);
    minLon = Math.min(minLon, p.longitude); maxLon = Math.max(maxLon, p.longitude);
  }
  return { minLat, maxLat, minLon, maxLon };
}

/** Region (centre and span) around a point at a web-map zoom level, for native maps. */
export function zoomRegion(p: LatLon, zoom = STREET_ZOOM): LatLon & { latitudeDelta: number; longitudeDelta: number } {
  const delta = 360 / 2 ** zoom;
  return { latitude: p.latitude, longitude: p.longitude, latitudeDelta: delta, longitudeDelta: delta };
}

/** Region that shows the whole box (a single point gets the street zoom). */
export function boundsRegion(b: MapBounds): LatLon & { latitudeDelta: number; longitudeDelta: number } {
  const min = 360 / 2 ** STREET_ZOOM;
  return {
    latitude: (b.minLat + b.maxLat) / 2,
    longitude: (b.minLon + b.maxLon) / 2,
    latitudeDelta: Math.max((b.maxLat - b.minLat) * 1.3, min),
    longitudeDelta: Math.max((b.maxLon - b.minLon) * 1.3, min),
  };
}

/** Nightly price of a dated result, the cards' rule: total / nights, whole liras. */
export function nightlyOf(offer: { totalAmount: number; nights: number; currency: string } | null | undefined): Nightly | null {
  if (!offer || !(offer.nights > 0) || !finite(offer.totalAmount)) return null;
  return { amount: Math.round(offer.totalAmount / offer.nights), currency: offer.currency };
}

/** "₺3.150": whole liras, Turkish grouping. */
export function wholeMoney(n: Nightly, locale = 'tr-TR'): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency', currency: n.currency, maximumFractionDigits: 0, minimumFractionDigits: 0,
      ...(locale === 'tr-TR' ? {} : { currencyDisplay: 'narrowSymbol' as const }),
    }).format(n.amount);
  } catch {
    return `${Math.round(n.amount)} ${n.currency}`;
  }
}

/** Text inside a price pin, null for a plain pin (undated search). */
export function pinText(n: Nightly | null | undefined, locale = 'tr-TR'): string | null {
  return n ? wholeMoney(n, locale) : null;
}

/** Pin text of an undated item with a from-price: "3.150 TL'den", null without a price. */
export function fromPinText(n: Nightly | null | undefined, locale = 'tr-TR', t: MapT = trT): string | null {
  if (!n || !finite(n.amount)) return null;
  return t("{price} TL'den", { price: new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(n.amount)) });
}

/** Accessible label of a pin: "<otel adı>, gecelik ₺X" or the name alone. */
export function pinLabel(name: string, n: Nightly | null | undefined, locale = 'tr-TR', t: MapT = trT): string {
  return n ? t('{name}, gecelik {price}', { name, price: wholeMoney(n, locale) }) : name;
}

/** "Gecelik ₺X'den" of the bottom card. */
export function nightlyLine(n: Nightly, rooms = 1, locale = 'tr-TR', t: MapT = trT): string {
  // PERSONA-FIXES 13.6: the price is for the whole group, named from two rooms on
  const price = wholeMoney(n, locale);
  return rooms >= 2 ? t("{count} oda, gecelik {price}'den", { count: rooms, price }) : t("Gecelik {price}'den", { price });
}

/** Link that opens the place in the phone's maps app or Google Maps (contract 2). */
export function mapsLink(platform: MapPlatform, p: LatLon, name: string): string {
  const ll = `${p.latitude},${p.longitude}`;
  if (platform === 'ios') return `https://maps.apple.com/?ll=${ll}&q=${encodeURIComponent(name)}`;
  if (platform === 'android') return `geo:${ll}?q=${ll}(${encodeURIComponent(name)})`;
  return googleMapsLink(p);
}

/** Fallback and web link. */
export function googleMapsLink(p: LatLon): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.latitude},${p.longitude}`;
}

/** "<n> otelin konumu henüz eklenmedi; bu oteller listede." or null when every result has a pin. */
export function missingLine(total: number, pinned: number, t: MapT = trT): string | null {
  const n = total - pinned;
  return n > 0 ? t('{count} otelin konumu henüz eklenmedi; bu oteller listede.', { count: n }) : null;
}

/** Accessible label of the hotel page preview. */
export function previewLabel(address: string | null | undefined, city: string | null | undefined, t: MapT = trT): string {
  const where = [address, city].filter((x) => x && x.trim()).join(', ');
  return where ? t('Otelin konumu: {place}. Haritada açın', { place: where }) : t('Otelin konumu. Haritada açın');
}

/** Same shape as TFn of lib/i18n, local so this file stays import free. */
export type MapT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: MapT = (text, values) => text.replace(/\{(\w+)\}/g, (all, name: string) => (values && name in values ? String(values[name]) : all));

/** OpenFreeMap styles (contract 2), no key. */
export const MAP_STYLE = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
} as const;

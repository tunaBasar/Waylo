/**
 * D118 "Hazır paketler" on the web (CURATED-PACKAGES-CONTRACT section 7): the plan a package starts, the planner
 * step order of a preset, and the cart-level package tag. Pure helpers on top, storage wrappers at the bottom.
 * Imports are type-only so tests can transpile this file alone.
 */

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);
import type { CuratedPackage, PackagePreset, PackageTag } from './curated-packages';
import type { PlanState } from './plan';

/**
 * Origin airports of a package's originCity (already filtered to that city): exactly one is preselected, several
 * become quick choices, none leaves the field as typed text.
 */
export function originAirportChoice<T extends { iataCode: string }>(airports: T[]): { preselect: T | null; choices: T[] } {
  const unique = airports.filter((a, i) => airports.findIndex(b => b.iataCode === a.iataCode) === i);
  if (unique.length === 1) return { preselect: unique[0], choices: [] };
  return { preselect: null, choices: unique };
}

/**
 * The tag follows the package hotel: false once the cart has hotel items and none is the package hotel (the quote page
 * labels hotel items "{hotel name} - {room type}"). No hotel in the cart yet, or an unknown package hotel: true.
 */
export function tagFollowsHotel(items: { vertical: string; label: string }[], hotelName: string | null | undefined): boolean {
  const hotels = items.filter(i => i.vertical === 'HOTEL');
  if (hotels.length === 0 || !hotelName) return true;
  return hotels.some(i => i.label === hotelName || i.label.startsWith(`${hotelName} - `));
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function addDaysIso(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** The planner state "Paketi planla" writes: city, adults, hotel, stay, transport mode (NONE = no transport) and the preset. */
export function planFromPackage(p: CuratedPackage, start: string, adults: number): PlanState {
  const checkOut = addDaysIso(start, p.nights);
  const preset: PackagePreset = {
    id: p.id, title: p.title, roomTypeId: p.hotel.roomTypeId, carBranchId: p.car?.branchId ?? null,
    carCategory: p.car?.category ?? null, transportMode: p.transport.mode, originCity: p.transport.originCity,
  };
  return {
    city: p.city,
    adults: Math.max(1, Math.floor(adults) || 1),
    from: start,
    hotel: { id: p.hotel.id, name: p.hotel.name, city: p.city },
    checkIn: start,
    checkOut,
    ...(p.transport.mode === 'FLIGHT' || p.transport.mode === 'BUS' ? { transport: p.transport.mode } : {}),
    curatedPackage: preset,
  };
}

/** Planner hotel step of the package: the hotel with its stay. */
export const packagePlanPath = (p: Pick<CuratedPackage, 'hotel'>) => `/plan/hotel/${encodeURIComponent(p.hotel.id)}`;

/** Next step after the hotel: a NONE transport skips the transport step, no car skips the car step. */
export function stepAfterHotel(preset: PackagePreset | null | undefined): string {
  if (!preset || preset.transportMode !== 'NONE') return '/plan/transport';
  return preset.carBranchId ? '/plan/car' : '/plan/trip';
}

/** Next step after the transport: no car in the package goes straight to the trip summary. */
export function stepAfterTransport(preset: PackagePreset | null | undefined): string {
  return preset && !preset.carBranchId ? '/plan/trip' : '/plan/car';
}

/** Room groups with the package room type first (stable for the rest). */
export function packageRoomFirst<T extends { roomTypeId: string }>(groups: T[], preset: PackagePreset | null | undefined): T[] {
  const id = preset?.roomTypeId;
  if (!id) return groups;
  return [...groups.filter(g => g.roomTypeId === id), ...groups.filter(g => g.roomTypeId !== id)];
}

/** Check-in dates of the start picker: inside the bounds and every night of the stay available (when the calendar knows it). */
export function startAvailable(
  days: { date: string; available: boolean }[], start: string, nights: number,
): boolean | null {
  if (!ISO.test(start) || nights < 1) return false;
  const byDate = new Map(days.map(d => [d.date, d.available]));
  for (let i = 0; i < nights; i++) {
    const v = byDate.get(addDaysIso(start, i));
    if (v === undefined) return null; // outside the calendar: unknown
    if (!v) return false;
  }
  return true;
}

/** Sum of the nightly prices of the stay, null when any night has no price. */
export function stayTotal(
  days: { date: string; available: boolean; price: { amount: number; currency: string } | null }[], start: string, nights: number,
): { total: number; currency: string } | null {
  const byDate = new Map(days.map(d => [d.date, d]));
  let total = 0;
  let currency: string | null = null;
  for (let i = 0; i < nights; i++) {
    const d = byDate.get(addDaysIso(start, i));
    if (!d || !d.available || !d.price) return null;
    total += d.price.amount;
    currency = currency ?? d.price.currency;
  }
  return nights > 0 && currency ? { total, currency } : null;
}

/** "Konaklama 12.500 TL'den başlıyor". */
export function stayFromText(total: number, currency: string, t: TFn = trT, locale = 'tr-TR'): string {
  const digits = String(Math.round(total)).replace(/\B(?=(\d{3})+(?!\d))/g, locale.startsWith('tr') ? '.' : ',');
  return t("Konaklama {price}'den başlıyor", { price: `${digits} ${currency === 'TRY' ? 'TL' : currency}` });
}

// ── Cart tag ────────────────────────────────────────────────────────────────

export const PACKAGE_TAG_PREFIX = 'waylo_cart_package.';
export const tagKey = (userId: string | null | undefined): string | null => (userId ? `${PACKAGE_TAG_PREFIX}${userId}` : null);

export function parseTag(raw: string | null): PackageTag | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown> | null;
    return o && typeof o.id === 'string' && o.id.trim() && typeof o.title === 'string' && o.title.trim()
      ? { id: o.id, title: o.title } : null;
  } catch {
    return null;
  }
}

/** The tag shown and sent: none on an empty cart. */
export const activeTag = (tag: PackageTag | null, itemCount: number): PackageTag | null => (itemCount > 0 ? tag : null);

/** True when a checkout error means the package is no longer sold: drop the tag, the next try goes without it. */
export const isPackageUnavailable = (status: number | null | undefined, code: string | null | undefined) =>
  status === 422 && code === 'PACKAGE_UNAVAILABLE';

function currentUser(): string | null {
  try {
    const raw = window.sessionStorage?.getItem('waylo_user') ?? window.localStorage.getItem('waylo_user');
    const u = JSON.parse(raw ?? 'null') as { id?: unknown } | null;
    return u && typeof u.id === 'string' ? u.id : null;
  } catch {
    return null;
  }
}

export function loadTag(): PackageTag | null {
  if (typeof window === 'undefined') return null;
  const key = tagKey(currentUser());
  return key ? parseTag(window.localStorage.getItem(key)) : null;
}

/** Package hotel name stored next to the tag (for tagFollowsHotel), null when unknown. */
export function parseTagHotel(raw: string | null): string | null {
  try {
    const o = JSON.parse(raw ?? 'null') as { hotelName?: unknown } | null;
    return o && typeof o.hotelName === 'string' && o.hotelName.trim() ? o.hotelName : null;
  } catch {
    return null;
  }
}

export function loadTagHotel(): string | null {
  if (typeof window === 'undefined') return null;
  const key = tagKey(currentUser());
  return key ? parseTagHotel(window.localStorage.getItem(key)) : null;
}

export function saveTag(tag: PackageTag | null, hotelName?: string | null): void {
  if (typeof window === 'undefined') return;
  const key = tagKey(currentUser());
  if (!key) return;
  if (tag) window.localStorage.setItem(key, JSON.stringify({ id: tag.id, title: tag.title, ...(hotelName ? { hotelName } : {}) }));
  else window.localStorage.removeItem(key);
  window.dispatchEvent(new Event('waylo-cart'));
}

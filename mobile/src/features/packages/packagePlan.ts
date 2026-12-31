/** D118 app-side pure helpers around the shared lib (curatedPackages.ts). No I/O, unit tested. */

import type { CalendarDay } from '@/api';
import { trT, type TFn } from '@/i18n/i18n';
import { addDaysIso, inBounds, maxAdultsFor, PACKAGE_UNAVAILABLE_TEXT, type CuratedPackage, type PackagePreset } from './curatedPackages';

const t: TFn = trT;

/** Max cards of the Keşfet shelf. */
export const PACKAGE_SHELF_SIZE = 6;
export const PACKAGE_LIST_TITLE = t('Hazır paketler');
export const PACKAGE_NOT_FOUND_TEXT = t('Paket bulunamadı veya artık yayında değil.');
export const PACKAGE_EMPTY_TEXT = t('Şu anda yayında hazır paket yok.');
export const PACKAGE_NO_DATE_TEXT = t('Bu paket için uygun giriş tarihi kalmadı.');
export const PACKAGE_DATE_UNAVAILABLE_TEXT = t('Otel bu tarihlerde dolu. Başka bir giriş tarihi seçin.');

/** "Konaklama 4.500 TL'den başlıyor". */
export const stayFromText = (total: number, t: TFn = trT, locale = 'tr-TR'): string =>
  t("Konaklama {price}'den başlıyor", { price: `${String(Math.round(total)).replace(/\B(?=(\d{3})+(?!\d))/g, locale.startsWith('tr') ? '.' : ',')} TL` });

/** "İstanbul · 3 gece" line of the card. */
export const cityNightsText = (p: Pick<CuratedPackage, 'city' | 'nights'>, t: TFn = trT): string => t('{city} · {count} gece', { city: p.city, count: p.nights });

/** Adults clamped to 1..maxAdultsFor(mode). */
export function clampAdults(n: number, mode: CuratedPackage['transport']['mode']): number {
  return Math.max(1, Math.min(maxAdultsFor(mode), Math.round(Number.isFinite(n) ? n : 1)));
}

/**
 * Stay check of a start date against the hotel calendar: 'unknown' when a night is outside the loaded days,
 * 'full' when a night is unavailable, else 'ok' with the total when every night has a TRY price.
 */
export function stayCheck(days: CalendarDay[], start: string, nights: number): { state: 'ok' | 'full' | 'unknown'; total: number | null } {
  const byDate = new Map(days.map((d) => [d.date, d]));
  let total = 0;
  let priced = true;
  for (let i = 0; i < nights; i++) {
    const d = byDate.get(addDaysIso(start, i));
    if (!d) return { state: 'unknown', total: null };
    if (!d.available) return { state: 'full', total: null };
    if (d.price && d.price.currency === 'TRY') total += d.price.amount; else priced = false;
  }
  return { state: 'ok', total: priced && nights > 0 ? total : null };
}

/** First start date inside the bounds whose whole stay is free in the calendar, else the bounds minimum (or null). */
export function firstStart(days: CalendarDay[], b: { min: string; max: string } | null, nights: number): string | null {
  if (!b) return null;
  for (const d of days) {
    if (inBounds(d.date, b) && stayCheck(days, d.date, nights).state === 'ok') return d.date;
  }
  return b.min;
}

/** Room groups with the package room type first (stable otherwise). */
export function packageRoomsFirst<T extends { roomTypeId: string }>(groups: T[][], roomTypeId: string | null | undefined): T[][] {
  if (!roomTypeId) return groups;
  const hit = groups.filter((g) => g[0]?.roomTypeId === roomTypeId);
  return hit.length ? [...hit, ...groups.filter((g) => g[0]?.roomTypeId !== roomTypeId)] : groups;
}

/** Where the planner goes after the hotel/transport step for a preset: NONE skips transport, no car skips the car. */
export function skipTransport(p: PackagePreset | null | undefined): boolean {
  return p?.transportMode === 'NONE';
}
export function skipCar(p: PackagePreset | null | undefined): boolean {
  return !!p && !p.carBranchId;
}

/** Checkout error of a tagged cart: the tag goes, the next try runs without it. */
export function isPackageUnavailable(err: { status?: number; code?: string | null } | null | undefined): boolean {
  return !!err && err.status === 422 && err.code === 'PACKAGE_UNAVAILABLE';
}
export { PACKAGE_UNAVAILABLE_TEXT };

/** The package departure city's airport to preselect: exactly one, else null (several become quick choices). */
export function presetOriginAirport<T>(list: T[] | null | undefined): T | null {
  return list && list.length === 1 ? list[0] : null;
}

/**
 * The cart tag follows the package hotel: false once the cart has a hotel item and none of them is the package hotel
 * (hotel cart labels start with "Otel adı · Oda"). Without a hotel item yet the tag stays.
 */
export function tagFollowsHotel(items: { vertical: string; label: string }[], hotelName: string | null | undefined): boolean {
  if (!hotelName) return true;
  const hotels = items.filter((i) => i.vertical === 'HOTEL');
  return hotels.length === 0 || hotels.some((i) => i.label.split(' · ')[0] === hotelName);
}

/**
 * D118 cross-link: published curated packages that include a given hotel. The public list is filtered by the
 * hotel's city on the server (size 50) and by hotel id here. Type-only import, so test/hotel-packages.test.mjs can
 * transpile this file on its own.
 */
import type { CuratedPackage } from './curated-packages';

export const HOTEL_PACKAGES_TITLE = 'Bu otelle hazır paketler';
export const HOTEL_PACKAGES_SIZE = 50;

export function packagesForHotel<T extends Pick<CuratedPackage, 'hotel'>>(items: readonly T[] | null | undefined, hotelId: string | null | undefined): T[] {
  if (!items || !hotelId) return [];
  return items.filter(p => p.hotel?.id === hotelId);
}

/** D118 cross-link: published curated packages that include this hotel (public list by city, filtered by hotel id). */
import { api } from '@/api';
import { curatedPackagePaths, type CuratedPackage, type CuratedPackagePage } from '@/features/packages/curatedPackages';

export const HOTEL_PACKAGES_TITLE = 'Bu otelle hazır paketler';
export const HOTEL_PACKAGES_SIZE = 50;

export function packagesForHotel<T extends Pick<CuratedPackage, 'hotel'>>(items: readonly T[] | null | undefined, hotelId: string | null | undefined): T[] {
  if (!items || !hotelId) return [];
  return items.filter((p) => p.hotel?.id === hotelId);
}

export async function fetchHotelPackages(hotelId: string, city: string): Promise<CuratedPackage[]> {
  const page = await api.get<CuratedPackagePage>(curatedPackagePaths.list({ city, size: HOTEL_PACKAGES_SIZE }));
  return packagesForHotel(page?.items, hotelId);
}

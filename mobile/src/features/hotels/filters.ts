// Sort and filter dated hotel results (SEARCH-DISCOVERY-CONTRACT.md section 28, in the style of sections 25 and 26). Pure, no I/O.
import { fold } from '@/features/places/fold';

export type HotelSortKey = 'price' | 'rating' | 'stars';

export interface HotelFilters {
  sort: HotelSortKey;
  stars: number[];
  score4: boolean;
  freeCancel: boolean;
  breakfast: boolean;
}

export const DEFAULT_HOTEL_FILTERS: HotelFilters = { sort: 'price', stars: [], score4: false, freeCancel: false, breakfast: false };

export const HOTEL_SORT_OPTIONS: { key: HotelSortKey; label: string }[] = [
  { key: 'price', label: 'En ucuz' },
  { key: 'rating', label: 'En yüksek puan' },
  { key: 'stars', label: 'Yıldız' },
];

export const STAR_OPTIONS = [3, 4, 5];
export const BREAKFAST_PLANS = ['BREAKFAST', 'HALF_BOARD', 'FULL_BOARD', 'ALL_INCLUSIVE'];

export interface HotelRow {
  name: string;
  starRating: number;
  averageScore?: number | null;
  reviewCount?: number | null;
  cheapestOffer?: { totalAmount: number; mealPlan?: string | null; cancellationPolicy?: string | null } | null;
}

const stars = (h: HotelRow) => Math.max(0, Math.min(5, Math.round(h.starRating)));
const price = (h: HotelRow): number | null => h.cheapestOffer?.totalAmount ?? null;
const reviews = (h: HotelRow) => h.reviewCount ?? 0;
const score = (h: HotelRow): number | null => (reviews(h) > 0 && h.averageScore != null ? h.averageScore : null);
/** Ascending, nulls last. */
const cmpNum = (a: number | null, b: number | null) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : a - b);
const cmpText = (a: string, b: string) => { const x = fold(a); const y = fold(b); return x < y ? -1 : x > y ? 1 : 0; };

/** Sorted copy. price: stay total (no price last). rating: score desc, reviews desc (no reviews last). stars: stars desc, then price. Ties by name. */
export function sortHotels<T extends HotelRow>(items: T[], sort: HotelSortKey): T[] {
  return items.map((t, i) => ({ t, i })).sort((a, b) => {
    const x = a.t; const y = b.t;
    const byPrice = cmpNum(price(x), price(y));
    let c: number;
    if (sort === 'rating') {
      const sx = score(x); const sy = score(y);
      c = cmpNum(sx === null ? null : -sx, sy === null ? null : -sy) || (reviews(y) - reviews(x)) || byPrice;
    } else if (sort === 'stars') {
      c = (stars(y) - stars(x)) || byPrice;
    } else {
      c = byPrice;
    }
    return c || cmpText(x.name, y.name) || a.i - b.i;
  }).map((r) => r.t);
}

export const isFreeCancel = (h: HotelRow) => h.cheapestOffer?.cancellationPolicy === 'FREE_CANCELLATION';
export const hasBreakfast = (h: HotelRow) => BREAKFAST_PLANS.includes(h.cheapestOffer?.mealPlan ?? '');
export const isScore4 = (h: HotelRow) => (score(h) ?? 0) >= 4;

/** Counts per chip; a chip is shown only when its count is above zero. */
export function hotelFilterCounts(items: HotelRow[]): { stars: { star: number; count: number }[]; score4: number; freeCancel: number; breakfast: number } {
  return {
    stars: STAR_OPTIONS.map((star) => ({ star, count: items.filter((h) => stars(h) === star).length })).filter((o) => o.count > 0),
    score4: items.filter(isScore4).length,
    freeCancel: items.filter(isFreeCancel).length,
    breakfast: items.filter(hasBreakfast).length,
  };
}

export function hotelMatches(h: HotelRow, f: HotelFilters): boolean {
  if (f.stars.length > 0 && !f.stars.includes(stars(h))) return false;
  if (f.score4 && !isScore4(h)) return false;
  if (f.freeCancel && !isFreeCancel(h)) return false;
  if (f.breakfast && !hasBreakfast(h)) return false;
  return true;
}

export function applyHotelFilters<T extends HotelRow>(items: T[], f: HotelFilters): T[] {
  return sortHotels(items.filter((h) => hotelMatches(h, f)), f.sort);
}

export const activeHotelFilterCount = (f: HotelFilters): number =>
  f.stars.length + (f.score4 ? 1 : 0) + (f.freeCancel ? 1 : 0) + (f.breakfast ? 1 : 0);

export const hotelSortLabel = (k: HotelSortKey, t: (text: string) => string = (s) => s): string =>
  t(HOTEL_SORT_OPTIONS.find((o) => o.key === k)?.label ?? 'En ucuz');

/** "4 yıldız (3)" */
export const starChipLabel = (star: number, count: number, t: (text: string, values?: Readonly<Record<string, string | number>>) => string
  = (s, v) => s.replace('{count}', String(v?.count)).replace('{hotels}', String(v?.hotels))): string =>
  t('{count} yıldız ({hotels})', { count: star, hotels: count });

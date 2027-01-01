// Sort and filter the hotel results (SEARCH-DISCOVERY-CONTRACT.md section 28): pure helpers, no imports, no I/O.
// URL: sort=price|rating|stars, stars= (repeated), score=4, free=1, breakfast=1. Defaults are left out.

export type HotelSortKey = 'price' | 'rating' | 'stars';

export interface HotelFilters {
  sort: HotelSortKey;
  stars: number[];
  score4: boolean;
  free: boolean;
  breakfast: boolean;
}

/** The fields of a landing card or a dated result the bar works on. */
export interface HotelRow {
  name?: string;
  starRating?: number | null;
  averageScore?: number | null;
  reviewCount?: number | null;
  fromPrice?: { amount: number } | null;
  cheapestOffer?: { totalAmount: number; mealPlan?: string; cancellationPolicy?: string } | null;
}

export const DEFAULT_HOTEL_FILTERS: HotelFilters = { sort: 'price', stars: [], score4: false, free: false, breakfast: false };

/** Same shape as TFn of lib/i18n, local so this file stays import free. */
export type HotelFilterT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: HotelFilterT = (text, values) => text.replace(/\{(\w+)\}/g, (all, name: string) => (values && name in values ? String(values[name]) : all));

export const HOTEL_SORT_OPTIONS: { key: HotelSortKey; label: string }[] = [
  { key: 'price', label: 'En ucuz' },
  { key: 'rating', label: 'En yüksek puan' },
  { key: 'stars', label: 'Yıldız' },
];

export const STAR_ORDER = [3, 4, 5];
export const BREAKFAST_PLANS = ['BREAKFAST', 'HALF_BOARD', 'FULL_BOARD', 'ALL_INCLUSIVE'];

/** Stay total on dated results, else the landing "from" price; null without a price. */
export function hotelPrice(h: HotelRow): number | null {
  if (h.cheapestOffer) return h.cheapestOffer.totalAmount;
  return h.fromPrice ? h.fromPrice.amount : null;
}

const hasReviews = (h: HotelRow) => h.averageScore != null && (h.reviewCount ?? 0) > 0;

/** Ascending price, hotels without a price last. */
const byPrice = (a: HotelRow, b: HotelRow): number => {
  const pa = hotelPrice(a), pb = hotelPrice(b);
  if (pa == null || pb == null) return (pa == null ? 1 : 0) - (pb == null ? 1 : 0);
  return pa - pb;
};

/** Stable sort. price: price, no price last. rating: score desc, reviews desc, no reviews last. stars: stars desc, then price. */
export function sortHotels<T extends HotelRow>(items: T[], sort: HotelSortKey): T[] {
  const cmp = (a: HotelRow, b: HotelRow): number => {
    if (sort === 'rating') {
      const ra = hasReviews(a), rb = hasReviews(b);
      if (!ra || !rb) return (ra ? 0 : 1) - (rb ? 0 : 1);
      return (b.averageScore as number) - (a.averageScore as number) || (b.reviewCount ?? 0) - (a.reviewCount ?? 0);
    }
    if (sort === 'stars') return (b.starRating ?? 0) - (a.starRating ?? 0) || byPrice(a, b);
    return byPrice(a, b);
  };
  return items.map((t, i) => ({ t, i })).sort((a, b) => cmp(a.t, b.t) || a.i - b.i).map(x => x.t);
}

export const matchesScore4 = (h: HotelRow) => hasReviews(h) && (h.averageScore as number) >= 4;
export const matchesFree = (h: HotelRow) => h.cheapestOffer?.cancellationPolicy === 'FREE_CANCELLATION';
export const matchesBreakfast = (h: HotelRow) => BREAKFAST_PLANS.includes(h.cheapestOffer?.mealPlan ?? '');

/** Filter then sort. No star selected means all stars. */
export function applyHotelFilters<T extends HotelRow>(items: T[], f: HotelFilters): T[] {
  return sortHotels(items.filter(h => (f.stars.length === 0 || f.stars.includes(h.starRating ?? 0))
    && (!f.score4 || matchesScore4(h)) && (!f.free || matchesFree(h)) && (!f.breakfast || matchesBreakfast(h))), f.sort);
}

export interface HotelCounts { stars: Record<number, number>; score4: number; free: number; breakfast: number }

/** How many hotels of the list match each chip. */
export function hotelCounts(items: HotelRow[]): HotelCounts {
  const stars: Record<number, number> = { 3: 0, 4: 0, 5: 0 };
  let score4 = 0, free = 0, breakfast = 0;
  for (const h of items) {
    if (h.starRating != null && h.starRating in stars) stars[h.starRating] += 1;
    if (matchesScore4(h)) score4 += 1;
    if (matchesFree(h)) free += 1;
    if (matchesBreakfast(h)) breakfast += 1;
  }
  return { stars, score4, free, breakfast };
}

/** "9 otelden 3 tanesi gösteriliyor"; "Bu filtrelerle sonuç yok." when filters hide everything. */
export function hotelSummaryText(total: number, shown: number, t: HotelFilterT = trT): string {
  if (total > 0 && shown === 0) return t('Bu filtrelerle sonuç yok.');
  if (total > 0 && shown >= total) return t('{count} otel', { count: total }); // y5: all shown
  return t('{count} otelden {shown} tanesi gösteriliyor', { count: total, shown });
}

export const hasHotelFilters = (f: HotelFilters) => f.stars.length > 0 || f.score4 || f.free || f.breakfast;

/** "Filtreleri temizle" keeps the sort. */
export const clearHotelFilters = (f: HotelFilters): HotelFilters => ({ ...DEFAULT_HOTEL_FILTERS, sort: f.sort });

const KEYS = ['sort', 'stars', 'score', 'free', 'breakfast'];

/** Reads the filters of a URL; missing or unknown values mean the defaults (old links keep working). */
export function decodeHotelFilters(q: URLSearchParams): HotelFilters {
  const s = q.get('sort');
  const stars = q.getAll('stars').map(Number);
  return {
    sort: s === 'rating' || s === 'stars' ? s : 'price',
    stars: STAR_ORDER.filter(v => stars.includes(v)),
    score4: q.get('score') === '4',
    free: q.get('free') === '1',
    breakfast: q.get('breakfast') === '1',
  };
}

/** Writes the filters into a copy of the query; defaults are left out, other keys are kept. */
export function encodeHotelFilters(base: URLSearchParams, f: HotelFilters): URLSearchParams {
  const q = new URLSearchParams(base);
  for (const k of KEYS) q.delete(k);
  if (f.sort !== 'price') q.set('sort', f.sort);
  for (const v of STAR_ORDER) if (f.stars.includes(v)) q.append('stars', String(v));
  if (f.score4) q.set('score', '4');
  if (f.free) q.set('free', '1');
  if (f.breakfast) q.set('breakfast', '1');
  return q;
}

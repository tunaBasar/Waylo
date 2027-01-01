/**
 * i3 (01.01.2027): "Otel bulunamadı" names what to loosen, with the true number of hotels each step would show.
 * Like emptyToursText in tour-search, but with counts and one button per step. Twin of
 * mobile/src/features/hotels/empty.ts, keep both identical below this comment.
 */
type T = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: T = (s, v) => s.replace(/\{(\w+)\}/g, (a, k: string) => (v && k in v ? String(v[k]) : a));

/** Web calls free cancellation `free`, the app `freeCancel`; both are handled. */
export interface LoosenFilters { sort: string; stars: number[]; score4: boolean; free?: boolean; freeCancel?: boolean; breakfast: boolean }
export type LoosenKey = 'search' | 'stars' | 'score4' | 'free' | 'breakfast';
export interface LoosenStep<F extends LoosenFilters> { key: LoosenKey; label: string; count: number; filters: F; search: string }

/**
 * One step per active filter: drop just that filter and count what is left. Steps that still show nothing are left
 * out; the rest come with the most hotels first. `apply` is applyHotelFilters, `named` the name search.
 */
export function hotelLoosenSteps<R, F extends LoosenFilters>(rows: R[], search: string, filters: F,
  apply: (rows: R[], f: F) => R[], named: (rows: R[], search: string) => R[], t: T = fill): LoosenStep<F>[] {
  const count = (s: string, f: F) => apply(named(rows, s), f).length;
  const steps: LoosenStep<F>[] = [];
  const push = (key: LoosenKey, label: string, s: string, f: F) => { const n = count(s, f); if (n > 0) steps.push({ key, label, count: n, filters: f, search: s }); };
  if (search) push('search', t('"{text}" aramasını kaldırın', { text: search }), '', filters);
  if (filters.stars.length) push('stars', t('Yıldız filtresini kaldırın'), search, { ...filters, stars: [] });
  if (filters.score4) push('score4', t('"Puanı 4 ve üzeri" filtresini kaldırın'), search, { ...filters, score4: false });
  if (filters.free || filters.freeCancel) push('free', t('"Ücretsiz iptal" filtresini kaldırın'), search,
    { ...filters, ...(filters.free ? { free: false } : {}), ...(filters.freeCancel ? { freeCancel: false } : {}) });
  if (filters.breakfast) push('breakfast', t('"Kahvaltı dahil" filtresini kaldırın'), search, { ...filters, breakfast: false });
  return steps.sort((a, b) => b.count - a.count);
}

/** Button text with the number: "Yıldız filtresini kaldırın (4 otel)". */
export const loosenButtonText = (label: string, count: number, t: T = fill): string => t('{label} ({count} otel)', { label, count });

/** Amenity steps: drop one amenity, the count comes from the server (null while loading, 0 = hidden). */
export function amenityLoosenSteps(codes: readonly string[], counts: Readonly<Record<string, number | null | undefined>>,
  label: (code: string) => string, t: T = fill): { code: string; text: string; count: number }[] {
  return codes.filter(c => (counts[c] ?? 0) > 0)
    .map(c => ({ code: c, count: counts[c] as number, text: loosenButtonText(t('"{name}" olmadan arayın', { name: label(c) }), counts[c] as number, t) }))
    .sort((a, b) => b.count - a.count);
}

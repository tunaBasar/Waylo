/**
 * Decision D127, finding a tour: the filters of /turlar in the address (shareable, back button works) and the texts around
 * them. Import-free twins: frontend/src/lib/tour-search.ts and mobile/src/features/tours/tourSearch.ts, keep both identical.
 * URL keys: to, from (departure city; the old "city" key still works), dateFrom, dateTo (yyyy-MM-dd), days, maxPrice, sort, page.
 */

export type DaysBucket = '' | '1' | '2-3' | '4-6' | '7+';
export type TourSort = 'date' | 'price' | 'duration';

export interface TourFilters {
  to: string;
  from: string;
  dateFrom: string;
  dateTo: string;
  days: DaysBucket;
  /** whole lira, '' = no limit */
  maxPrice: string;
  sort: TourSort;
  page: number;
}

export const EMPTY_FILTERS: TourFilters = { to: '', from: '', dateFrom: '', dateTo: '', days: '', maxPrice: '', sort: 'date', page: 0 };

/** "Kaç gün" choices, value and Turkish label (translated where shown). */
export const DAYS_OPTIONS: { value: DaysBucket; label: string }[] = [
  { value: '', label: 'Hepsi' }, { value: '1', label: '1' }, { value: '2-3', label: '2-3' }, { value: '4-6', label: '4-6' }, { value: '7+', label: '7 ve üzeri' },
];

export const SORT_OPTIONS: { value: TourSort; label: string }[] = [
  { value: 'date', label: 'En yakın tarih' }, { value: 'price', label: 'En düşük fiyat' }, { value: 'duration', label: 'En kısa süre' },
];

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const clean = (v: string | null | undefined, max = 80): string => (v ?? '').trim().slice(0, max);

/** Reads the filters from the address; anything unknown or impossible is left out, never an error. */
export function parseTourFilters(get: (key: string) => string | null): TourFilters {
  const days = clean(get('days'));
  const sort = clean(get('sort'));
  const price = clean(get('maxPrice'));
  let dateFrom = ISO.test(clean(get('dateFrom'))) ? clean(get('dateFrom')) : '';
  let dateTo = ISO.test(clean(get('dateTo'))) ? clean(get('dateTo')) : '';
  if (dateFrom && dateTo && dateTo < dateFrom) [dateFrom, dateTo] = [dateTo, dateFrom];
  const page = Number(clean(get('page')));
  return {
    to: clean(get('to')),
    from: clean(get('from')) || clean(get('city')),
    dateFrom, dateTo,
    days: (DAYS_OPTIONS.some((o) => o.value === days) ? days : '') as DaysBucket,
    maxPrice: /^\d{1,7}$/.test(price) && Number(price) > 0 ? String(Number(price)) : '',
    sort: (SORT_OPTIONS.some((o) => o.value === sort) ? sort : 'date') as TourSort,
    page: Number.isInteger(page) && page > 0 ? page : 0,
  };
}

/** The address query of the filters ('' for none); defaults are left out so a plain /turlar stays plain. */
export function tourFiltersQuery(f: TourFilters): string {
  const q: [string, string][] = [];
  if (f.to) q.push(['to', f.to]);
  if (f.from) q.push(['from', f.from]);
  if (f.dateFrom) q.push(['dateFrom', f.dateFrom]);
  if (f.dateTo) q.push(['dateTo', f.dateTo]);
  if (f.days) q.push(['days', f.days]);
  if (f.maxPrice) q.push(['maxPrice', f.maxPrice]);
  if (f.sort !== 'date') q.push(['sort', f.sort]);
  if (f.page > 0) q.push(['page', String(f.page)]);
  return q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}

/** "Kaç gün" as the server's minDays and maxDays. */
export function daysRange(d: DaysBucket): { minDays?: number; maxDays?: number } {
  switch (d) {
    case '1': return { minDays: 1, maxDays: 1 };
    case '2-3': return { minDays: 2, maxDays: 3 };
    case '4-6': return { minDays: 4, maxDays: 6 };
    case '7+': return { minDays: 7 };
    default: return {};
  }
}

/** The query of GET /api/tours for the filters, page size included. */
export function tourApiQuery(f: TourFilters, size = 12): string {
  const r = daysRange(f.days);
  const q: [string, string][] = [['page', String(f.page)], ['size', String(size)]];
  if (f.to) q.push(['to', f.to]);
  if (f.from) q.push(['city', f.from]);
  if (f.dateFrom) q.push(['dateFrom', f.dateFrom]);
  if (f.dateTo) q.push(['dateTo', f.dateTo]);
  if (r.minDays) q.push(['minDays', String(r.minDays)]);
  if (r.maxDays) q.push(['maxDays', String(r.maxDays)]);
  if (f.maxPrice) q.push(['maxPrice', f.maxPrice]);
  if (f.sort !== 'date') q.push(['sort', f.sort]);
  return q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}

/** Filters that narrow the list (the sort and the page do not count): the number on "Filtrele". */
export function activeFilterCount(f: TourFilters): number {
  return [f.to, f.from, f.dateFrom || f.dateTo, f.days, f.maxPrice].filter(Boolean).length;
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Quick months: this month (from today) and the next five, each as a whole-month date range with its Turkish name. */
export function quickMonths(today: string): { label: string; dateFrom: string; dateTo: string }[] {
  const [y, m] = today.split('-').map(Number);
  const out: { label: string; dateFrom: string; dateTo: string }[] = [];
  for (let i = 0; i < 6; i++) {
    const year = y + Math.floor((m - 1 + i) / 12);
    const month = ((m - 1 + i) % 12) + 1;
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    out.push({ label: MONTHS[month - 1], dateFrom: i === 0 ? today : `${year}-${pad(month)}-01`, dateTo: `${year}-${pad(month)}-${pad(last)}` });
  }
  return out;
}

type T = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: T = (text, values) => text.replace(/\{(\w+)\}/g, (m, k: string) => (values && k in values ? String(values[k]) : m));

/** Empty list: names the filter to loosen, in the order dates, price, days, place, departure city. */
export function emptyToursText(f: TourFilters, t: T = fill): string {
  if (f.dateFrom || f.dateTo) return t('Bu tarihlerde tur yok. Tarih aralığını genişletin.');
  if (f.maxPrice) return t('Bu fiyata tur yok. Kişi başı en çok tutarı artırın.');
  if (f.days) return t('Bu sürede tur yok. Gün sayısını değiştirin.');
  if (f.to) return t('{place} için tur yok. Başka bir yer deneyin.', { place: f.to });
  if (f.from) return t('{city} kalkışlı yayında tur yok.', { city: f.from });
  return t('Şu anda yayında tur yok.');
}

/** Result count for screen readers and the heading. */
export const resultCountText = (count: number, t: T = fill): string => t('{count} tur bulundu', { count });

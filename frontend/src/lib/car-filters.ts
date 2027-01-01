// Sort and filter the city car results (SEARCH-DISCOVERY-CONTRACT.md section 26): pure helpers, no I/O.
// URL: sort=price|deposit, company=, transmission=, fuel=, category= (all repeated except sort).
import type { TFn } from './i18n';

/** Turkish default of the texts below (import-free at runtime, node tests load this file alone). */
const trT: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (all, k: string) => (values && k in values ? String(values[k]) : all));

export type CarSortKey = 'price' | 'deposit';

export interface CarFilters {
  sort: CarSortKey;
  companies: string[];
  transmissions: string[];
  fuels: string[];
  categories: string[];
}

/** The fields of a city offer the bar works on. */
export interface CarRow {
  companyName: string;
  branchName: string;
  totalAmount: number;
  depositAmount: number;
  transmission: string;
  fuelType: string;
  category: string;
}

export interface CarOption { key: string; label: string; count: number }

export const DEFAULT_CAR_FILTERS: CarFilters = { sort: 'price', companies: [], transmissions: [], fuels: [], categories: [] };

export const CAR_SORT_OPTIONS: { key: CarSortKey; label: string }[] = [
  { key: 'price', label: 'En ucuz' },
  { key: 'deposit', label: 'En düşük depozito' },
];

export const TRANSMISSION_ORDER = ['AUTOMATIC', 'MANUAL'];
export const FUEL_ORDER = ['PETROL', 'DIESEL', 'LPG', 'HYBRID', 'ELECTRIC'];
export const CATEGORY_ORDER = ['ECONOMY', 'COMPACT', 'MIDSIZE', 'FULLSIZE', 'SUV', 'MINIVAN', 'LUXURY', 'VAN'];

const byName = (a: string, b: string) => a.localeCompare(b, 'tr');

/** Stable sort. price: total, then company, then branch. deposit: deposit, then total, then company, then branch. */
export function sortCars<T extends CarRow>(items: T[], sort: CarSortKey): T[] {
  const cmp = (a: CarRow, b: CarRow): number => {
    const tail = byName(a.companyName, b.companyName) || byName(a.branchName, b.branchName);
    return sort === 'deposit'
      ? a.depositAmount - b.depositAmount || a.totalAmount - b.totalAmount || tail
      : a.totalAmount - b.totalAmount || tail;
  };
  return items.map((t, i) => ({ t, i })).sort((a, b) => cmp(a.t, b.t) || a.i - b.i).map(x => x.t);
}

/** Filter then sort. An empty list means all. */
export function applyCarFilters<T extends CarRow>(items: T[], f: CarFilters): T[] {
  const ok = (list: string[], v: string) => list.length === 0 || list.includes(v);
  return sortCars(items.filter(o => ok(f.companies, o.companyName) && ok(f.transmissions, o.transmission)
    && ok(f.fuels, o.fuelType) && ok(f.categories, o.category)), f.sort);
}

/** One entry per company with its count, Turkish alphabetical order. */
export function carCompanyCounts(items: CarRow[]): { name: string; count: number }[] {
  const map = new Map<string, number>();
  for (const o of items) map.set(o.companyName, (map.get(o.companyName) ?? 0) + 1);
  return [...map].map(([name, count]) => ({ name, count })).sort((a, b) => byName(a.name, b.name));
}

/** Only the values present in the results, in the given order, with labels and counts. */
export function carOptions(items: CarRow[], field: 'transmission' | 'fuelType' | 'category',
  order: string[], labels: Record<string, string>): CarOption[] {
  const map = new Map<string, number>();
  for (const o of items) map.set(o[field], (map.get(o[field]) ?? 0) + 1);
  return order.filter(k => map.has(k)).map(k => ({ key: k, label: labels[k] ?? k, count: map.get(k)! }));
}

/** "Otomatik (3)", "Pusula Araç Kiralama (2)". */
export const optionLabel = (o: { label?: string; name?: string; count: number }) => `${o.label ?? o.name} (${o.count})`;

/** "16 araçtan 5 tanesi gösteriliyor"; "Bu filtrelerle sonuç yok." when filters hide everything. */
export function carSummaryText(total: number, shown: number, t: TFn = trT): string {
  if (total > 0 && shown === 0) return t('Bu filtrelerle sonuç yok.');
  if (total > 0 && shown >= total) return t('{count} araç', { count: total }); // y5: all shown
  return t('{total} araçtan {shown} tanesi gösteriliyor', { total, shown });
}

/** City mode without offers. */
export const cityEmptyText = (city: string, t: TFn = trT) =>
  t('Bu tarihlerde {city} için müsait araç yok. Bir şube seçerseniz nedenlerini görürsünüz.', { city });

export const isDefaultCar = (f: CarFilters) => f.sort === 'price' && f.companies.length === 0
  && f.transmissions.length === 0 && f.fuels.length === 0 && f.categories.length === 0;

const KEYS = ['sort', 'company', 'transmission', 'fuel', 'category'];
const known = (q: URLSearchParams, key: string, order: string[]) => order.filter(v => q.getAll(key).includes(v));

/** Reads the filters of a URL; missing or unknown values mean the defaults (old links keep working). */
export function decodeCarFilters(q: URLSearchParams): CarFilters {
  return {
    sort: q.get('sort') === 'deposit' ? 'deposit' : 'price',
    companies: [...new Set(q.getAll('company').map(s => s.trim()).filter(Boolean))],
    transmissions: known(q, 'transmission', TRANSMISSION_ORDER),
    fuels: known(q, 'fuel', FUEL_ORDER),
    categories: known(q, 'category', CATEGORY_ORDER),
  };
}

/** Writes the filters into a copy of the query; defaults are left out. */
export function encodeCarFilters(base: URLSearchParams, f: CarFilters): URLSearchParams {
  const q = new URLSearchParams(base);
  for (const k of KEYS) q.delete(k);
  if (f.sort !== 'price') q.set('sort', f.sort);
  for (const c of f.companies) q.append('company', c);
  for (const v of TRANSMISSION_ORDER) if (f.transmissions.includes(v)) q.append('transmission', v);
  for (const v of FUEL_ORDER) if (f.fuels.includes(v)) q.append('fuel', v);
  for (const v of CATEGORY_ORDER) if (f.categories.includes(v)) q.append('category', v);
  return q;
}

/** "Firma · Şube" line of a city card. */
export const companyBranchLine = (o: Pick<CarRow, 'companyName' | 'branchName'>) => `${o.companyName} · ${o.branchName}`;

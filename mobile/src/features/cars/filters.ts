// Sort and filter car offers (SEARCH-DISCOVERY-CONTRACT.md section 26, in the style of section 25). Pure, no I/O.
import { fold } from '@/features/places/fold';
import { trT, type TFn } from '@/i18n/i18n';

export type CarSortKey = 'price' | 'deposit';

export interface CarFilters {
  sort: CarSortKey;
  companies: string[];
  transmissions: string[];
  fuels: string[];
  categories: string[];
}

export const DEFAULT_CAR_FILTERS: CarFilters = { sort: 'price', companies: [], transmissions: [], fuels: [], categories: [] };

export const CAR_SORT_OPTIONS: { key: CarSortKey; label: string }[] = [
  { key: 'price', label: 'En ucuz' },
  { key: 'deposit', label: 'En düşük depozito' },
];

export const CATEGORY_LABEL: Record<string, string> = {
  ECONOMY: 'Ekonomi', COMPACT: 'Kompakt', MIDSIZE: 'Orta', FULLSIZE: 'Büyük', SUV: 'SUV', MINIVAN: 'Minivan', LUXURY: 'Lüks', VAN: 'Van',
};
export const TRANSMISSION_LABEL: Record<string, string> = { AUTOMATIC: 'Otomatik', MANUAL: 'Manuel' };
export const FUEL_LABEL: Record<string, string> = { PETROL: 'Benzin', DIESEL: 'Dizel', LPG: 'LPG', HYBRID: 'Hibrit', ELECTRIC: 'Elektrik' };

const label = (map: Record<string, string>, v: string) => map[v] ?? v;
export const categoryLabel = (v: string, t: TFn = trT) => t(label(CATEGORY_LABEL, v));
export const transmissionLabel = (v: string, t: TFn = trT) => t(label(TRANSMISSION_LABEL, v));
export const fuelLabel = (v: string, t: TFn = trT) => t(label(FUEL_LABEL, v));

/** "Ekonomi · Otomatik · Benzin · 5 koltuk" */
export const carSpecLine = (o: { category: string; transmission: string; fuelType: string; seatCount: number }, t: TFn = trT): string =>
  t('{category} · {transmission} · {fuel} · {count} koltuk', { category: categoryLabel(o.category, t), transmission: transmissionLabel(o.transmission, t), fuel: fuelLabel(o.fuelType, t), count: o.seatCount });

/** "Pusula Araç Kiralama · İstanbul Havalimanı (IST)"; null when the offer has neither. */
export function companyBranchLine(o: { companyName?: string | null; branchName?: string | null }): string | null {
  const parts = [o.companyName, o.branchName].filter((x): x is string => !!x && x.trim().length > 0);
  return parts.length > 0 ? parts.join(' · ') : null;
}

export interface CarRow {
  totalAmount: number;
  depositAmount: number;
  category: string;
  transmission: string;
  fuelType: string;
  companyName?: string | null;
  branchName?: string | null;
}

const company = (o: CarRow) => o.companyName ?? '';
const cmpText = (a: string, b: string) => { const x = fold(a); const y = fold(b); return x < y ? -1 : x > y ? 1 : 0; };

/** Sorted copy. price: total, then company, then branch. deposit: deposit, then total, then company, then branch. */
export function sortCars<T extends CarRow>(items: T[], sort: CarSortKey): T[] {
  return items.map((t, i) => ({ t, i })).sort((a, b) => {
    const x = a.t; const y = b.t;
    const total = x.totalAmount - y.totalAmount;
    const tie = cmpText(company(x), company(y)) || cmpText(x.branchName ?? '', y.branchName ?? '');
    const c = sort === 'deposit' ? (x.depositAmount - y.depositAmount) || total || tie : total || tie;
    return c || a.i - b.i;
  }).map((r) => r.t);
}

/** Companies with counts, by name in Turkish order. Empty when there is at most one company (the filter is hidden). */
export function carCompanyCounts(items: CarRow[]): { name: string; count: number }[] {
  const m = new Map<string, number>();
  for (const o of items) { const c = company(o); if (c) m.set(c, (m.get(c) ?? 0) + 1); }
  if (m.size < 2) return [];
  return [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

/** Values present in the list, in the order of the label map (unknown values last). */
function present(items: CarRow[], pick: (o: CarRow) => string, map: Record<string, string>): string[] {
  const set = new Set(items.map(pick));
  const order = Object.keys(map);
  const rank = (v: string) => { const i = order.indexOf(v); return i < 0 ? order.length : i; };
  return [...set].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

export const transmissionOptions = (items: CarRow[]) => present(items, (o) => o.transmission, TRANSMISSION_LABEL);
export const fuelOptions = (items: CarRow[]) => present(items, (o) => o.fuelType, FUEL_LABEL);
export const categoryOptions = (items: CarRow[]) => present(items, (o) => o.category, CATEGORY_LABEL);

export function carMatches(o: CarRow, f: CarFilters): boolean {
  if (f.companies.length > 0 && !f.companies.includes(company(o))) return false;
  if (f.transmissions.length > 0 && !f.transmissions.includes(o.transmission)) return false;
  if (f.fuels.length > 0 && !f.fuels.includes(o.fuelType)) return false;
  if (f.categories.length > 0 && !f.categories.includes(o.category)) return false;
  return true;
}

export function applyCarFilters<T extends CarRow>(items: T[], f: CarFilters): T[] {
  return sortCars(items.filter((o) => carMatches(o, f)), f.sort);
}

export const activeCarFilterCount = (f: CarFilters): number =>
  f.companies.length + f.transmissions.length + f.fuels.length + f.categories.length;

export const carSortLabel = (k: CarSortKey, t: TFn = trT): string => t(CAR_SORT_OPTIONS.find((o) => o.key === k)?.label ?? 'En ucuz');

/** City mode without offers. */
export const cityEmptyText = (city: string, t: TFn = trT): string =>
  t('Bu tarihlerde {city} için müsait araç yok. Bir şube seçerseniz nedenlerini görürsünüz.', { city });

export const CITY_MODE_NOTE = 'Aracı aldığınız şubeye teslim edersiniz.';
export const ALL_BRANCHES = 'Tüm şubeler';

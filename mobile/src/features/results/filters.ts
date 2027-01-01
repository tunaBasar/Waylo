// Sort and filter flight and bus results (SEARCH-DISCOVERY-CONTRACT.md section 25). Pure, no I/O, no clock.
import type { FlightOffer, TripOffer } from '@/api';
import { offerGroupTotal } from '@/features/flights/passengers';
import { travelMinutes } from '@/features/travelTime';
import { translate, trT, type TFn } from '@/i18n/i18n';

export type SortKey = 'price' | 'early' | 'late' | 'short';
export type Slot = 'morning' | 'noon' | 'evening' | 'night';
export type ResultKind = 'flight' | 'bus' | 'car' | 'hotel';

export interface ResultFilters {
  sort: SortKey;
  companies: string[];
  slots: Slot[];
  cabin: string | null;
}

export const DEFAULT_FILTERS: ResultFilters = { sort: 'price', companies: [], slots: [], cabin: null };

export const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'price', label: translate(null, 'tr', 'En ucuz') },
  { key: 'early', label: translate(null, 'tr', 'En erken kalkış') },
  { key: 'late', label: translate(null, 'tr', 'En geç kalkış') },
  { key: 'short', label: translate(null, 'tr', 'En kısa süre') },
];

export const SLOT_OPTIONS: { key: Slot; name: string; range: string }[] = [
  { key: 'morning', name: translate(null, 'tr', 'Sabah'), range: '06:00-11:59' },
  { key: 'noon', name: translate(null, 'tr', 'Öğle'), range: '12:00-17:59' },
  { key: 'evening', name: translate(null, 'tr', 'Akşam'), range: '18:00-23:59' },
  { key: 'night', name: translate(null, 'tr', 'Gece'), range: '00:00-05:59' },
];

/** The common shape both result lists are reduced to. */
export interface ResultRow {
  price: number;
  dep: string;
  arr: string;
  company: string;
  cabin: string | null;
}

export const flightRow = (o: FlightOffer, adults: number): ResultRow => ({
  // D124: the family total as soon as the offer has children or infants (as the web), so INTERNAL child fares sort right
  price: adults > 1 || (o.children ?? 0) + (o.infants ?? 0) > 0 ? offerGroupTotal(o, adults, o.children ?? 0) : o.totalAmount,
  dep: o.departureTime, arr: o.arrivalTime, company: o.airline, cabin: o.cabin,
});

export const busRow = (t: TripOffer): ResultRow => ({
  price: t.price, dep: t.departureAt, arr: t.arrivalAt, company: t.companyName ?? `${t.fromCity} → ${t.toCity}`, cabin: null,
});

const HAS_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/i;
const TR_OFFSET_MS = 3 * 3600 * 1000;

/** Minutes of the Istanbul day (0..1439): instants shift to UTC+3, wall-clock strings are read as written. -1 when unparsable. */
export function istanbulMinuteOfDay(dep: string): number {
  const ms = Date.parse(HAS_OFFSET.test(dep) ? dep : `${dep}Z`);
  if (Number.isNaN(ms)) return -1;
  const shifted = HAS_OFFSET.test(dep) ? ms + TR_OFFSET_MS : ms;
  const day = 86400000;
  return Math.floor((((shifted % day) + day) % day) / 60000);
}

/** Absolute departure time in ms for ordering (wall-clock and instants on the same Istanbul scale). */
function depKey(dep: string): number {
  const ms = Date.parse(HAS_OFFSET.test(dep) ? dep : `${dep}Z`);
  if (Number.isNaN(ms)) return Number.MAX_SAFE_INTEGER;
  return HAS_OFFSET.test(dep) ? ms + TR_OFFSET_MS : ms;
}

export function departureSlot(dep: string): Slot | null {
  const m = istanbulMinuteOfDay(dep);
  if (m < 0) return null;
  const h = Math.floor(m / 60);
  if (h < 6) return 'night';
  if (h < 12) return 'morning';
  if (h < 18) return 'noon';
  return 'evening';
}

/** Sorted copy. Ties: price -> departure, departure -> price, duration -> price -> departure. Stable otherwise. */
export function sortResults<T>(items: T[], row: (t: T) => ResultRow, sort: SortKey): T[] {
  const rows = items.map((t, i) => ({ t, r: row(t), i }));
  rows.sort((a, b) => {
    const pa = a.r.price - b.r.price;
    const da = depKey(a.r.dep) - depKey(b.r.dep);
    let c = 0;
    if (sort === 'price') c = pa || da;
    else if (sort === 'early') c = da || pa;
    else if (sort === 'late') c = -da || pa;
    else c = (travelMinutes(a.r.dep, a.r.arr) - travelMinutes(b.r.dep, b.r.arr)) || pa || da;
    return c || a.i - b.i;
  });
  return rows.map((x) => x.t);
}

/** Companies of the day with counts, by name in Turkish order. */
export function companyCounts<T>(items: T[], row: (t: T) => ResultRow): { name: string; count: number }[] {
  const m = new Map<string, number>();
  for (const t of items) { const c = row(t).company; m.set(c, (m.get(c) ?? 0) + 1); }
  return [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

export const cabinLabel = (c: string, t: TFn = trT): string => (c === 'ECONOMY' ? t('Ekonomi') : c === 'BUSINESS' ? t('Business') : c === 'PREMIUM_ECONOMY' ? t('Premium Ekonomi') : c === 'FIRST' ? t('First') : c);

/** Cabins to offer as a filter: only when the day has two or more different cabins (Ekonomi first). */
export function cabinOptions<T>(items: T[], row: (t: T) => ResultRow): string[] {
  const set = new Set<string>();
  for (const t of items) { const c = row(t).cabin; if (c) set.add(c); }
  if (set.size < 2) return [];
  const order = (c: string) => (c === 'ECONOMY' ? 0 : c === 'BUSINESS' ? 1 : 2);
  return [...set].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
}

export function matches(r: ResultRow, f: ResultFilters): boolean {
  if (f.companies.length > 0 && !f.companies.includes(r.company)) return false;
  if (f.slots.length > 0) { const s = departureSlot(r.dep); if (!s || !f.slots.includes(s)) return false; }
  if (f.cabin && r.cabin !== f.cabin) return false;
  return true;
}

/** Filtered and sorted list. */
export function applyFilters<T>(items: T[], row: (t: T) => ResultRow, f: ResultFilters): T[] {
  return sortResults(items.filter((t) => matches(row(t), f)), row, f.sort);
}

export const activeFilterCount = (f: ResultFilters): number => f.companies.length + f.slots.length + (f.cabin ? 1 : 0);

export const NO_MATCH_TEXT = translate(null, 'tr', 'Bu filtrelerle sonuç yok.');

/** "7 uçuştan 3 tanesi gösteriliyor" / "5 seferden 2 tanesi gösteriliyor"; NO_MATCH_TEXT when none is left. */
export function summaryText(kind: ResultKind, total: number, shown: number, t: TFn = trT): string {
  if (total > 0 && shown === 0) return t(NO_MATCH_TEXT);
  const v = { count: total, shown };
  // y5: all shown = "2 sefer", not "2 seferden 2 tanesi gösteriliyor"
  if (total > 0 && shown >= total) {
    return kind === 'flight' ? t('{count} uçuş', v) : kind === 'car' ? t('{count} araç', v) : kind === 'hotel' ? t('{count} otel', v) : t('{count} sefer', v);
  }
  return kind === 'flight' ? t('{count} uçuştan {shown} tanesi gösteriliyor', v) : kind === 'car' ? t('{count} araçtan {shown} tanesi gösteriliyor', v)
    : kind === 'hotel' ? t('{count} otelden {shown} tanesi gösteriliyor', v) : t('{count} seferden {shown} tanesi gösteriliyor', v);
}

export const companyChipLabel = (name: string, count: number): string => `${name} (${count})`;
export const slotChipLabel = (s: Slot, t: TFn = trT): string => { const o = SLOT_OPTIONS.find((x) => x.key === s); return o ? `${t(o.name)} ${o.range}` : s; };
export const sortLabel = (k: SortKey, t: TFn = trT): string => t((SORT_OPTIONS.find((o) => o.key === k) ?? SORT_OPTIONS[0]).label);

export function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

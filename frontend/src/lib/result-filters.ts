// Sort and filter flight and bus results (SEARCH-DISCOVERY-CONTRACT.md section 25): pure helpers, no I/O.
// URL: sort=price|early|late|short, airline= or company= repeated, slot=morning|noon|evening|night repeated, cabin=.

// Import-free t() default (I18N-GLOSSARY: `t: TFn = trT` last).
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export type SortKey = 'price' | 'early' | 'late' | 'short';
export type Slot = 'morning' | 'noon' | 'evening' | 'night';
export type ResultKind = 'flight' | 'bus';

export interface ResultFilters { sort: SortKey; companies: string[]; slots: Slot[]; cabin: string | null }

/** The common shape a flight offer or a bus trip is reduced to. */
export interface ResultRow {
  company: string;
  departure: string;
  arrival: string;
  /** price compared by "En ucuz" (group price when adults > 1) */
  price: number;
  cabin?: string | null;
}

export const DEFAULT_FILTERS: ResultFilters = { sort: 'price', companies: [], slots: [], cabin: null };

export const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'price', label: 'En ucuz' },
  { key: 'early', label: 'En erken kalkış' },
  { key: 'late', label: 'En geç kalkış' },
  { key: 'short', label: 'En kısa süre' },
];

export const SLOT_OPTIONS: { key: Slot; label: string; range: string }[] = [
  { key: 'morning', label: 'Sabah', range: '06:00-11:59' },
  { key: 'noon', label: 'Öğle', range: '12:00-17:59' },
  { key: 'evening', label: 'Akşam', range: '18:00-23:59' },
  { key: 'night', label: 'Gece', range: '00:00-05:59' },
];

const SORTS: SortKey[] = ['price', 'early', 'late', 'short'];
const SLOTS: Slot[] = ['morning', 'noon', 'evening', 'night'];
const HAS_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/i;
const ISTANBUL_SHIFT_MS = 3 * 3600 * 1000; // Turkey has no DST

const instant = (s: string): number => Date.parse(HAS_OFFSET.test(s) ? s : `${s}Z`);

/** Minutes after midnight, Istanbul time: an offset-aware instant (e.g. stored in UTC, "...Z") is shifted to +03:00,
 * a wall clock string without an offset is read as it is (same rule as travel-time arrivalClock). */
export function istanbulMinutes(iso: string): number {
  if (HAS_OFFSET.test(iso)) {
    const d = new Date(Date.parse(iso) + ISTANBUL_SHIFT_MS);
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  }
  const m = /T(\d{2}):(\d{2})/.exec(iso);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

/** Departure slot: 06:00-11:59 morning, 12:00-17:59 noon, 18:00-23:59 evening, 00:00-05:59 night. */
export function slotOf(iso: string): Slot {
  const h = Math.floor(istanbulMinutes(iso) / 60);
  if (h < 6) return 'night';
  if (h < 12) return 'morning';
  if (h < 18) return 'noon';
  return 'evening';
}

const minutes = (r: ResultRow) => Math.round((instant(r.arrival) - instant(r.departure)) / 60000);
const dep = (r: ResultRow) => instant(r.departure);

/** Stable sort: price ties by departure, early/late ties by price, short ties by price then departure. */
export function sortRows<T>(items: T[], sort: SortKey, row: (t: T) => ResultRow): T[] {
  const cmp = (a: ResultRow, b: ResultRow): number => {
    switch (sort) {
      case 'early': return dep(a) - dep(b) || a.price - b.price;
      case 'late': return dep(b) - dep(a) || a.price - b.price;
      case 'short': return minutes(a) - minutes(b) || a.price - b.price || dep(a) - dep(b);
      default: return a.price - b.price || dep(a) - dep(b);
    }
  };
  return items.map((t, i) => ({ t, i, r: row(t) }))
    .sort((a, b) => cmp(a.r, b.r) || a.i - b.i)
    .map(x => x.t);
}

/** Filter then sort. An empty company or slot list means all; cabin null means all. */
export function applyFilters<T>(items: T[], f: ResultFilters, row: (t: T) => ResultRow): T[] {
  const kept = items.filter(t => {
    const r = row(t);
    if (f.companies.length > 0 && !f.companies.includes(r.company)) return false;
    if (f.slots.length > 0 && !f.slots.includes(slotOf(r.departure))) return false;
    if (f.cabin && (r.cabin ?? null) !== f.cabin) return false;
    return true;
  });
  return sortRows(kept, f.sort, row);
}

/** One entry per company of the day's results with its count, in Turkish alphabetical order. */
export function companyCounts<T>(items: T[], row: (t: T) => ResultRow): { name: string; count: number }[] {
  const map = new Map<string, number>();
  for (const t of items) { const c = row(t).company; map.set(c, (map.get(c) ?? 0) + 1); }
  return [...map].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

/** "Mavi Ufuk Hava Yolları (3)". */
export const companyLabel = (c: { name: string; count: number }) => `${c.name} (${c.count})`;

/** Cabin choices: only when both ECONOMY and BUSINESS are in the day's results, else empty (no cabin filter shown). */
export function cabinOptions<T>(items: T[], row: (t: T) => ResultRow): { key: string; label: string }[] {
  const set = new Set(items.map(t => row(t).cabin ?? ''));
  return set.has('ECONOMY') && set.has('BUSINESS')
    ? [{ key: 'ECONOMY', label: 'Ekonomi' }, { key: 'BUSINESS', label: 'Business' }]
    : [];
}

/** "7 uçuştan 3 tanesi gösteriliyor" / "5 seferden 2 tanesi gösteriliyor"; "Bu filtrelerle sonuç yok." when none shown. */
export function summaryText(kind: ResultKind, total: number, shown: number, t: TFn = trT): string {
  if (total > 0 && shown === 0) return t('Bu filtrelerle sonuç yok.');
  // y5: all shown = "2 sefer", not "2 seferden 2 tanesi gösteriliyor"
  if (total > 0 && shown >= total) return kind === 'flight' ? t('{count} uçuş', { count: total }) : t('{count} sefer', { count: total });
  return kind === 'flight' ? t('{total} uçuştan {shown} tanesi gösteriliyor', { total, shown }) : t('{total} seferden {shown} tanesi gösteriliyor', { total, shown });
}

export const isDefault = (f: ResultFilters) => f.sort === 'price' && f.companies.length === 0 && f.slots.length === 0 && !f.cabin;

const companyParam = (kind: ResultKind) => (kind === 'flight' ? 'airline' : 'company');

/** Reads the filters of a URL; missing or unknown values mean the defaults (old links keep working). */
export function decodeFilters(kind: ResultKind, q: URLSearchParams): ResultFilters {
  const sort = q.get('sort');
  const companies = [...new Set(q.getAll(companyParam(kind)).map(s => s.trim()).filter(Boolean))];
  const slots = SLOTS.filter(s => q.getAll('slot').includes(s));
  const cabin = kind === 'flight' ? (q.get('cabin') || null) : null;
  return { sort: SORTS.includes(sort as SortKey) ? (sort as SortKey) : 'price', companies, slots, cabin };
}

/** Writes the filters into a copy of the query; defaults are left out so plain searches keep their short links. */
export function encodeFilters(kind: ResultKind, base: URLSearchParams, f: ResultFilters): URLSearchParams {
  const q = new URLSearchParams(base);
  const cp = companyParam(kind);
  for (const k of ['sort', cp, 'slot', 'cabin']) q.delete(k);
  if (f.sort !== 'price') q.set('sort', f.sort);
  for (const c of f.companies) q.append(cp, c);
  for (const s of SLOTS) if (f.slots.includes(s)) q.append('slot', s);
  if (kind === 'flight' && f.cabin) q.set('cabin', f.cabin);
  return q;
}

/** Adds or removes one value of a list (company or slot toggle). */
export const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

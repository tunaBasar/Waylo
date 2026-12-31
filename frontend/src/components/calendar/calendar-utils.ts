/** Pure helpers of the calendar family (MonthGrid, DateRangePicker, DateField). No imports, no DOM. */

export const MONTH_NAMES_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
// Import-free t() default (I18N-GLOSSARY: `t: TFn = trT` last).
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** Monday first. */
export const WEEKDAYS_TR = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];

export interface YearMonth { year: number; month: number } // month 1-12

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const p2 = (n: number) => String(n).padStart(2, '0');

export function parseIso(iso: string | null | undefined): [number, number, number] | null {
  const m = iso ? ISO.exec(iso) : null;
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth({ year: y, month: mo })) return null;
  return [y, mo, d];
}

export const toIso = (y: number, m: number, d: number) => `${y}-${p2(m)}-${p2(d)}`;

export function ymOf(iso: string): YearMonth | null {
  const p = parseIso(iso);
  return p ? { year: p[0], month: p[1] } : null;
}

export const ymKey = (ym: YearMonth) => `${ym.year}-${p2(ym.month)}`;
export const compareYm = (a: YearMonth, b: YearMonth) => (a.year - b.year) * 12 + (a.month - b.month);

export function addMonths(ym: YearMonth, n: number): YearMonth {
  const total = ym.year * 12 + (ym.month - 1) + n;
  return { year: Math.floor(total / 12), month: (total % 12 + 12) % 12 + 1 };
}

export const monthTitle = (ym: YearMonth, t: TFn = trT) => `${t(MONTH_NAMES_TR[ym.month - 1])} ${ym.year}`;

export function daysInMonth(ym: YearMonth): number {
  return new Date(Date.UTC(ym.year, ym.month, 0)).getUTCDate();
}

/** 0 = Monday ... 6 = Sunday. */
export function weekdayIndex(iso: string): number {
  const p = parseIso(iso);
  if (!p) return 0;
  return (new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay() + 6) % 7;
}

export function addDaysIso(iso: string, n: number): string {
  const p = parseIso(iso);
  if (!p) return iso;
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return toIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** dd.MM.yyyy. */
export function formatDmy(iso: string | null | undefined, t: TFn = trT): string {
  const p = parseIso(iso);
  // The pattern comes from the dictionary: "10.02.2027" in Turkish, "10/02/2027" in English.
  return p ? t('{day}.{month}.{year}', { day: p2(p[2]), month: p2(p[1]), year: p[0] }) : '';
}

/** dd.MM. */
export function formatDm(iso: string | null | undefined): string {
  const p = parseIso(iso);
  return p ? `${p2(p[2])}.${p2(p[1])}` : '';
}

/** Parses dd.MM.yyyy, dd/MM/yyyy or dd-MM-yyyy (also single digits) to yyyy-MM-dd, null when it is not a real date. */
export function parseDmy(text: string): string | null {
  const m = /^\s*(\d{1,2})[./-](\d{1,2})[./-](\d{4})\s*$/.exec(text);
  if (!m) return null;
  const iso = toIso(Number(m[3]), Number(m[2]), Number(m[1]));
  return parseIso(iso) ? iso : null;
}

/**
 * Cells of one month, Monday first: leading blanks, then every day as ISO. Days outside [min, max] are null too,
 * so a picker built on a price calendar shows only the days that exist in it.
 */
export function monthCells(ym: YearMonth, min?: string | null, max?: string | null): (string | null)[] {
  const first = toIso(ym.year, ym.month, 1);
  const cells: (string | null)[] = Array.from({ length: weekdayIndex(first) }, () => null);
  const n = daysInMonth(ym);
  for (let d = 1; d <= n; d++) {
    const iso = toIso(ym.year, ym.month, d);
    cells.push((min && iso < min) || (max && iso > max) ? null : iso);
  }
  return cells;
}

/** Where a day sits in the chosen range. */
export function rangeBand(iso: string, start: string | null | undefined, end: string | null | undefined): 'start' | 'end' | 'middle' | null {
  if (!start) return null;
  if (iso === start) return 'start';
  if (!end) return null;
  if (iso === end) return 'end';
  return iso > start && iso < end ? 'middle' : null;
}

/** Target of a keyboard move: arrows +-1/+-7 days, Home/End week edges, PageUp/PageDown +-1 month. Null for other keys. */
export function moveDay(iso: string, key: string): string | null {
  switch (key) {
    case 'ArrowLeft': return addDaysIso(iso, -1);
    case 'ArrowRight': return addDaysIso(iso, 1);
    case 'ArrowUp': return addDaysIso(iso, -7);
    case 'ArrowDown': return addDaysIso(iso, 7);
    case 'Home': return addDaysIso(iso, -weekdayIndex(iso));
    case 'End': return addDaysIso(iso, 6 - weekdayIndex(iso));
    case 'PageUp': case 'PageDown': {
      const p = parseIso(iso);
      if (!p) return null;
      const ym = addMonths({ year: p[0], month: p[1] }, key === 'PageUp' ? -1 : 1);
      return toIso(ym.year, ym.month, Math.min(p[2], daysInMonth(ym)));
    }
    default: return null;
  }
}

export const clampIso = (iso: string, min?: string | null, max?: string | null) =>
  min && iso < min ? min : max && iso > max ? max : iso;

/** Month a date popover opens on (12.17): the value, else today, always inside min/max so a month can be chosen. */
export function openMonth(value: string | null | undefined, today: string, min?: string | null, max?: string | null): YearMonth | null {
  return ymOf(clampIso(value || today, min, max));
}

export function currencySymbol(currency: string): string {
  return currency === 'TRY' ? '₺' : currency === 'EUR' ? '€' : currency === 'USD' ? '$' : `${currency} `;
}

/** "₺3.680": rounded, dot thousands separator, never "3,6B". */
export function priceChip(amount: number, currency = 'TRY'): string {
  const n = Math.round(Math.abs(amount));
  const digits = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${amount < 0 ? '-' : ''}${currencySymbol(currency)}${digits}`;
}

/** Days whose price is the lowest of the visible ones. Empty when every price is the same (nothing stands out). */
export function cheapestDates(prices: Record<string, number>, visible: string[]): Set<string> {
  const priced = visible.filter(d => typeof prices[d] === 'number');
  if (priced.length === 0) return new Set();
  const values = priced.map(d => prices[d]);
  const min = Math.min(...values);
  if (min === Math.max(...values)) return new Set();
  return new Set(priced.filter(d => prices[d] === min));
}

/** Sum of the nightly prices of [checkIn, checkOut). `complete` is false when a night has no price. */
export function nightsTotal(prices: Record<string, number>, checkIn: string, checkOut: string): { nights: number; total: number; complete: boolean } {
  let nights = 0, total = 0, complete = true;
  for (let d = checkIn; d < checkOut && nights < 400; d = addDaysIso(d, 1)) {
    nights++;
    if (typeof prices[d] === 'number') total += prices[d]; else complete = false;
  }
  return { nights, total, complete };
}

/** "3 gece · 01.12 - 04.12". */
export function rangeSummary(checkIn: string, checkOut: string): string {
  const n = nightsTotal({}, checkIn, checkOut).nights;
  return `${n} gece · ${formatDm(checkIn)} - ${formatDm(checkOut)}`;
}

/** What a date field is for. It decides the default bounds and the years the year list offers. */
export type DateKind = 'travel' | 'birth' | 'past' | 'expiry' | 'filter';

/** The same day n years away (29 February becomes 28 February in a non leap year). */
export function shiftYears(iso: string, n: number): string {
  const p = parseIso(iso);
  if (!p) return iso;
  const y = p[0] + n;
  return toIso(y, p[1], Math.min(p[2], daysInMonth({ year: y, month: p[1] })));
}

/** Bounds of a kind. A bound that is given always wins over the default of the kind. */
export function kindBounds(kind: DateKind | undefined, today: string, min?: string, max?: string): { min?: string; max?: string } {
  switch (kind) {
    case 'travel': return { min: min ?? today, max: max ?? shiftYears(today, 1) };
    case 'birth': return { min: min ?? shiftYears(today, -110), max: max ?? today };
    case 'past': return { min: min ?? shiftYears(today, -70), max: max ?? today };
    case 'expiry': return { min: min ?? today, max: max ?? shiftYears(today, 20) };
    case 'filter': return { min: min ?? shiftYears(today, -3), max: max ?? shiftYears(today, 2) };
    default: return { min, max };
  }
}

/** Years of the year list: only years that can be chosen, plus the year of the current value and of the shown month. */
export function yearWindow(minIso: string | undefined, maxIso: string | undefined, today: string, value: string, shownYear: number): number[] {
  const thisYear = parseIso(today)?.[0] ?? new Date().getFullYear();
  const first = parseIso(minIso)?.[0] ?? thisYear - 100;
  const last = parseIso(maxIso)?.[0] ?? thisYear + 20;
  const extra = [parseIso(value)?.[0], shownYear].filter((y): y is number => typeof y === 'number');
  const lo = Math.min(first, ...extra), hi = Math.max(last, ...extra);
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}

/** Long spoken date: "20 Ocak 2027". */
export function formatLongTr(iso: string | null | undefined, t: TFn = trT): string {
  const p = parseIso(iso);
  return p ? `${p[2]} ${t(MONTH_NAMES_TR[p[1] - 1])} ${p[0]}` : '';
}

/**
 * Accessible name of a date field button: "Giriş: 20 Ocak 2027" or "Giriş: seçilmedi". With `shown` (the text the button
 * displays, "20.01.2027" or "gg.aa.yyyy") that text is part of the name too (WCAG 2.5.3 label in name, axe
 * label-content-name-mismatch): "Giriş: 20.01.2027, 20 Ocak 2027", "Doğum tarihi: gg.aa.yyyy, seçilmedi".
 */
export function dateFieldName(label: string, value: string | null | undefined, t: TFn = trT, shown?: string): string {
  const long = formatLongTr(value, t) || t('seçilmedi');
  return shown ? `${label}: ${shown}, ${long}` : `${label}: ${long}`;
}

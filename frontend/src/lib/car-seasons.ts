/**
 * D125 CAR-SEASON-PRICES-CONTRACT: season prices of the rental company's rates (partner "Fiyatlar").
 * Import-free on purpose (node --test loads it directly); the API calls live in car-seasons-api.ts.
 */

export interface RateSeason {
  id: string;
  rateId: string;
  name: string | null;
  validFrom: string; // yyyy-MM-dd, both days included
  validTo: string;
  dailyRate: number;
}

export interface SeasonInput {
  name: string;
  validFrom: string;
  validTo: string;
  dailyRate: string; // as typed
}

export type BulkAction = 'PERCENT' | 'PRICE';

export interface BulkSeasonInput {
  /** 'ALL' = every rate of the company, else a branch id. */
  scope: string;
  name: string;
  validFrom: string;
  validTo: string;
  action: BulkAction;
  value: string;
  rounding: 1 | 5 | 10 | 50;
}

export interface BulkSeasonItem {
  rateId: string;
  branchId: string;
  category: string;
  transmission: string;
  currency: string;
  currentDailyRate: number;
  newDailyRate: number;
  conflict: 'OVERLAP' | 'LIMIT' | null;
  conflictingSeason: RateSeason | null;
}

export interface BulkSeasonResult { applied: boolean; items: BulkSeasonItem[] }

export const MAX_SEASONS = 60;
export const ROUNDINGS = [1, 5, 10, 50] as const;

/** "2027-06-01" to "01.06.2027". */
export function dmy(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

/** Seasons of one rate: the ones that still run or come (by start), and the past ones (newest first, folded on screen). */
export function splitSeasons(seasons: RateSeason[], today: string): { current: RateSeason[]; past: RateSeason[] } {
  const byStart = [...seasons].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  return {
    current: byStart.filter(s => s.validTo >= today),
    past: byStart.filter(s => s.validTo < today).reverse(),
  };
}

/** "Yaz, 01.06.2027 - 31.08.2027" (the price is shown next to it). */
export function seasonLabel(s: Pick<RateSeason, 'name' | 'validFrom' | 'validTo'>): string {
  const range = `${dmy(s.validFrom)} - ${dmy(s.validTo)}`;
  return s.name ? `${s.name}, ${range}` : range;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Shown when a price cannot be read at all. */
export const AMOUNT_FORMAT_TEXT = 'Fiyatı 1500 ya da 1500,50 gibi yazın.';

/**
 * Money as typed the Turkish way: "1500", "1500,50", "1.500", "12.500", "1.500,50" (a dot before exactly three digits
 * separates thousands), also "1500.50"; else null.
 */
export function parseAmount(raw: string): number | null {
  const s = raw.trim().replace(/\s/g, '');
  if (!s) return null;
  let normal: string;
  if (/^-?\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) normal = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+(,\d{1,2})?$/.test(s)) normal = s.replace(',', '.');
  else if (/^-?\d+(\.\d{1,2})?$/.test(s)) normal = s;
  else return null;
  return Number(normal);
}

/** Field errors of a season form (same rules as the server, so the 422 is rare). */
export function validateSeason(f: SeasonInput, today: string): Partial<Record<keyof SeasonInput, string>> {
  const e: Partial<Record<keyof SeasonInput, string>> = {};
  if (f.name.trim().length > 60) e.name = 'Ad en çok 60 karakter olabilir.';
  if (!DATE.test(f.validFrom)) e.validFrom = 'Başlangıç tarihini seçin.';
  if (!DATE.test(f.validTo)) e.validTo = 'Bitiş tarihini seçin.';
  else if (DATE.test(f.validFrom) && f.validTo < f.validFrom) e.validTo = 'Bitiş, başlangıçtan önce olamaz.';
  else if (f.validTo < today) e.validTo = 'Bitiş tarihi geçmişte olamaz.';
  const price = parseAmount(f.dailyRate);
  if (price === null) e.dailyRate = AMOUNT_FORMAT_TEXT;
  else if (price <= 0) e.dailyRate = 'Günlük fiyatı 0\'dan büyük girin.';
  return e;
}

export function validateBulk(f: BulkSeasonInput, today: string): Partial<Record<keyof BulkSeasonInput, string>> {
  const e: Partial<Record<keyof BulkSeasonInput, string>> = {};
  const base = validateSeason({ name: f.name, validFrom: f.validFrom, validTo: f.validTo, dailyRate: '1' }, today);
  if (base.name) e.name = base.name;
  if (base.validFrom) e.validFrom = base.validFrom;
  if (base.validTo) e.validTo = base.validTo;
  const v = parseAmount(f.value);
  if (f.action === 'PERCENT') {
    if (v === null || v < -90 || v > 300) e.value = 'Yüzde -90 ile 300 arasında olmalıdır.';
  } else if (v === null) {
    e.value = AMOUNT_FORMAT_TEXT;
  } else if (v <= 0) {
    e.value = 'Günlük fiyatı 0\'dan büyük girin.';
  }
  return e;
}

/** Request body of POST .../rates/seasons/bulk. */
export function bulkBody(f: BulkSeasonInput, preview: boolean) {
  return {
    allRates: f.scope === 'ALL' ? true : null,
    branchId: f.scope === 'ALL' ? null : f.scope,
    name: f.name.trim() || null,
    validFrom: f.validFrom,
    validTo: f.validTo,
    action: f.action,
    value: parseAmount(f.value),
    rounding: f.rounding,
    preview,
  };
}

export function seasonBody(f: SeasonInput) {
  return { name: f.name.trim() || null, validFrom: f.validFrom, validTo: f.validTo, dailyRate: parseAmount(f.dailyRate) };
}

/** The Turkish sentence of a season error of the server (code and English message with the other season's dates). */
export function seasonErrorText(code: string | null | undefined, message?: string | null): string | null {
  switch (code) {
    case 'SEASON_OVERLAP': {
      const m = /season (.*?)\s*(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})/.exec(message ?? '');
      if (!m) return 'Bu tarihler başka bir sezonla çakışıyor.';
      const name = m[1].trim();
      return `Bu tarihler ${name ? `"${name}" sezonuyla ` : 'başka bir sezonla '}(${dmy(m[2])} - ${dmy(m[3])}) çakışıyor.`;
    }
    case 'INVALID_SEASON_RANGE': return 'Bitiş, başlangıçtan önce olamaz.';
    case 'SEASON_IN_PAST': return 'Bitiş tarihi geçmişte olamaz.';
    case 'SEASON_LIMIT': return `Bir fiyata en çok ${MAX_SEASONS} sezon eklenebilir.`;
    case 'INVALID_PERCENT': return 'Yüzde -90 ile 300 arasında olmalıdır.';
    case 'INVALID_PRICE': return 'Günlük fiyatı 0\'dan büyük girin.';
    case 'INVALID_ROUNDING': return 'Yuvarlama 1, 5, 10 veya 50 olabilir.';
    case 'NO_RATE': return 'Seçtiğiniz kapsamda tanımlı fiyat yok.';
    default: return null;
  }
}

/** Preview summary above the apply button. */
export function bulkSummary(items: BulkSeasonItem[]): { ok: number; conflicts: number } {
  const conflicts = items.filter(i => i.conflict !== null).length;
  return { ok: items.length - conflicts, conflicts };
}

/** Why a preview row cannot be stored, or null. */
export function bulkConflictText(i: BulkSeasonItem): string | null {
  if (i.conflict === 'LIMIT') return `En çok ${MAX_SEASONS} sezon`;
  if (i.conflict === 'OVERLAP' && i.conflictingSeason) return `Çakışıyor: ${seasonLabel(i.conflictingSeason)}`;
  if (i.conflict === 'OVERLAP') return 'Başka bir sezonla çakışıyor';
  return null;
}

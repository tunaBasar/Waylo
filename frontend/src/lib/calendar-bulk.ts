/**
 * Bulk closing and opening of hotel days (contract 4.7). The plan only builds the items of the existing inventory
 * write (PUT /api/hotels/{id}/inventory, which marks every touched row MANUAL, so the automatic rule never reopens
 * the days). Pure, no network.
 */
import type { DailyInventory, InventoryUpdateItem, IsoDate } from './partner';

export const MAX_BULK_DAYS = 366;
/** Items per inventory request on the server (InventoryUpdateRequest). */
export const MAX_ITEMS_PER_REQUEST = 400;

const DAY_MS = 86_400_000;

function utc(iso: IsoDate): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function isoOf(ms: number): IsoDate {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** Days from..to inclusive, or null when a date is missing or wrong, to is before from, or more than 366 days. */
export function bulkRangeDays(from: IsoDate, to: IsoDate): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return null;
  const n = Math.round((utc(to) - utc(from)) / DAY_MS) + 1;
  return n >= 1 && n <= MAX_BULK_DAYS ? n : null;
}

export function bulkRangeError(from: IsoDate, to: IsoDate): string | null {
  if (!from || !to) return 'Başlangıç ve bitiş tarihini seçin.';
  if (utc(to) < utc(from)) return 'Bitiş tarihi başlangıçtan önce olamaz.';
  if (bulkRangeDays(from, to) === null) return `En fazla ${MAX_BULK_DAYS} günlük aralık seçebilirsiniz.`;
  return null;
}

export interface BulkRequest { roomTypeId: string; items: InventoryUpdateItem[] }
export interface BulkPlan {
  /** One request per room type, each with at most 400 items (366 days always fit). */
  requests: BulkRequest[];
  roomTypes: number;
  /** Days of the chosen range. */
  days: number;
  /** Days without an inventory row (no allotment defined): nothing to close or open there, they are left alone. */
  skipped: number;
}

/**
 * Plan for closing (close = true) or opening days of the chosen room types. Only days that have an inventory row and
 * are not already in the wanted state become items; existing reservations are not touched because only stopSell is sent.
 */
export function planBulkStopSell(input: {
  from: IsoDate; to: IsoDate; roomTypeIds: string[]; close: boolean;
  rows: Record<string, Pick<DailyInventory, 'stayDate' | 'stopSell' | 'version'>[]>;
}): BulkPlan | null {
  const days = bulkRangeDays(input.from, input.to);
  if (days === null || input.roomTypeIds.length === 0) return null;
  const requests: BulkRequest[] = [];
  let skipped = 0;
  for (const roomTypeId of input.roomTypeIds) {
    const byDate = new Map((input.rows[roomTypeId] ?? []).map(r => [r.stayDate, r]));
    const items: InventoryUpdateItem[] = [];
    for (let i = 0; i < days; i++) {
      const stayDate = isoOf(utc(input.from) + i * DAY_MS);
      const row = byDate.get(stayDate);
      if (!row) { skipped++; continue; }
      if (row.stopSell === input.close) continue;
      items.push({ roomTypeId, stayDate, stopSell: input.close, expectedVersion: row.version ?? null });
    }
    if (items.length > 0) requests.push({ roomTypeId, items });
  }
  return { requests, roomTypes: input.roomTypeIds.length, days, skipped };
}

/** Shown before saving and repeated in the toast when days of the range are not in the calendar yet. */
export function missingDaysText(n: number): string {
  return `${n} gün henüz takvimde yok. Takvime eklendiklerinde satışa açık gelirler, o günleri ayrıca kapatmanız gerekir.`;
}

/** "3 oda tipi, 90 gün kapatılacak. Mevcut rezervasyonlar etkilenmez." */
export function bulkPreviewText(plan: Pick<BulkPlan, 'roomTypes' | 'days'>, close: boolean): string {
  return `${plan.roomTypes} oda tipi, ${plan.days} gün ${close ? 'kapatılacak' : 'açılacak'}. Mevcut rezervasyonlar etkilenmez.`;
}

/** "3 oda tipinde 90 gün kapatıldı." (12.18: days of the range, not the number of written rows). */
export function bulkDoneText(plan: Pick<BulkPlan, 'roomTypes' | 'days'>, close: boolean): string {
  return `${plan.roomTypes} oda tipinde ${plan.days} gün ${close ? 'kapatıldı' : 'açıldı'}.`;
}

/** "31.12.2026 - 06.01.2027" for the calendar header cell. */
export function dateRangeTitle(from: IsoDate, to: IsoDate): string {
  const dmy = (s: IsoDate) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split('-').reverse().join('.') : s);
  return `${dmy(from)} - ${dmy(to)}`;
}

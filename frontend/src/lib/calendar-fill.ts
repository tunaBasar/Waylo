/**
 * D137 calendar: "Hepsine oda sayısı" and "Hepsine fiyat" for a range of days, saved at once (no "Uygula" that keeps the
 * values only on the screen). Pure, no network: builds the items of the existing inventory and rate writes.
 */
import type { InventoryUpdateItem, IsoDate, RateUpdateItem } from './partner';
import { bulkRangeDays } from './calendar-bulk';

export const MAX_INVENTORY_ITEMS = 400;
export const MAX_RATE_ITEMS = 500;

function utc(iso: IsoDate): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
function isoOf(ms: number): IsoDate {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export interface RangeFillPlan { inventory: InventoryUpdateItem[][]; rates: RateUpdateItem[][]; days: number }

/** null when the range is wrong or nothing is to be written (neither rooms nor price given). */
export function planRangeFill(input: {
  from: IsoDate; to: IsoDate; roomTypeId: string; rooms: number | null; price: number | null;
  ratePlanIds: string[]; occupancy: number; currency: string;
}): RangeFillPlan | null {
  const days = bulkRangeDays(input.from, input.to);
  if (days === null || (input.rooms === null && (input.price === null || input.ratePlanIds.length === 0))) return null;
  const inv: InventoryUpdateItem[] = [];
  const rates: RateUpdateItem[] = [];
  for (let i = 0; i < days; i++) {
    const stayDate = isoOf(utc(input.from) + i * 86_400_000);
    if (input.rooms !== null) inv.push({ roomTypeId: input.roomTypeId, stayDate, allotment: input.rooms, expectedVersion: null });
    if (input.price !== null) {
      for (const ratePlanId of input.ratePlanIds) {
        rates.push({ roomTypeId: input.roomTypeId, ratePlanId, stayDate, occupancy: input.occupancy, amount: input.price, currency: input.currency, expectedVersion: null });
      }
    }
  }
  return { inventory: chunks(inv, MAX_INVENTORY_ITEMS), rates: chunks(rates, MAX_RATE_ITEMS), days };
}

/** "Kaydedilmemiş 14 gün": distinct days with a change in the grid, whatever was changed on them. */
export function unsavedDays(edits: { allotment: Record<string, string>; stopSell: Record<string, boolean>; amount: Record<string, string> }): number {
  const days = new Set<string>([...Object.keys(edits.allotment), ...Object.keys(edits.stopSell)]);
  for (const k of Object.keys(edits.amount)) days.add(k.split('|')[1] ?? k);
  return days.size;
}

export function unsavedText(n: number): string | null {
  return n > 0 ? `Kaydedilmemiş ${n} gün` : null;
}

/** "12.01.2027 - 25.01.2027 arası 14 gün kaydedildi: 6 oda, gecesi 1.500." */
export function rangeFillDoneText(from: IsoDate, to: IsoDate, days: number, rooms: number | null, price: number | null): string {
  const tr = (iso: IsoDate) => iso.split('-').reverse().join('.');
  const parts = [rooms !== null ? `${rooms} oda` : null, price !== null ? `gecesi ${price.toLocaleString('tr-TR')}` : null].filter(Boolean);
  return `${tr(from)} - ${tr(to)} arası ${days} gün kaydedildi: ${parts.join(', ')}.`;
}

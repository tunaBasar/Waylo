import type { AvailableOffer } from '@/api';
import { offerPolicyText } from '@/features/format';

/** APP-HOME-CONTRACT 2.2: one card per room type, rate plans cheapest first, cards by their cheapest rate. */
export function groupRooms(offers: AvailableOffer[]): AvailableOffer[][] {
  const map = new Map<string, AvailableOffer[]>();
  for (const o of offers) { const g = map.get(o.roomTypeId); if (g) g.push(o); else map.set(o.roomTypeId, [o]); }
  return [...map.values()].map((g) => [...g].sort((a, b) => a.totalAmount - b.totalAmount)).sort((a, b) => a[0].totalAmount - b[0].totalAmount);
}

const MEAL: Record<string, string> = { ROOM_ONLY: 'Sadece oda', BREAKFAST: 'Oda kahvaltı', BED_AND_BREAKFAST: 'Oda kahvaltı', HALF_BOARD: 'Yarım pansiyon', FULL_BOARD: 'Tam pansiyon', ALL_INCLUSIVE: 'Her şey dahil' };
export const roomMealText = (m: string | null | undefined): string => (m ? MEAL[m] ?? m : 'Sadece oda');

/** Cancellation line of a rate plan: "5 gün öncesine kadar ücretsiz iptal" (free) or "İade edilmez". */
export function roomCancelLine(
  o: Pick<AvailableOffer, 'cancellationPolicy' | 'freeCancellationDaysBefore'>, checkIn: string | null | undefined, now: Date = new Date(),
): { free: boolean; text: string } {
  const policy = offerPolicyText(o.cancellationPolicy, o.freeCancellationDaysBefore, checkIn, now);
  if (policy.startsWith('İade edilmez')) return { free: false, text: 'İade edilmez' };
  if (!policy.endsWith('ücretsiz iptal')) return { free: false, text: policy };
  const d = o.freeCancellationDaysBefore ?? 0;
  return { free: true, text: d > 0 ? `${d} gün öncesine kadar ücretsiz iptal` : 'Girişe kadar ücretsiz iptal' };
}

/** "En fazla 2 yetişkin, 1 çocuk"; null when the API does not send the capacity. */
export function capacityText(o: Pick<AvailableOffer, 'maxAdults' | 'maxChildren'>): string | null {
  if (!o.maxAdults) return null;
  return `En fazla ${o.maxAdults} yetişkin${o.maxChildren ? `, ${o.maxChildren} çocuk` : ''}`;
}

/** Nightly price of a stay, rounded; null when the stay has no nights. */
export const nightlyAmount = (o: Pick<AvailableOffer, 'totalAmount' | 'nights'>): number | null => (o.nights > 0 ? Math.round(o.totalAmount / o.nights) : null);

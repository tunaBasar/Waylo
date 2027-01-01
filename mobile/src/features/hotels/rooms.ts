import type { AvailableOffer } from '@/api';
import { offerPolicyText } from '@/features/format';

/** Same shape as TFn of i18n/i18n (local: these helpers run in node tests without the dictionary). Turkish default. */
export type HotelT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: HotelT = (text, values) => text.replace(/\{(\w+)\}/g, (all, name: string) => (values && name in values ? String(values[name]) : all));

/** APP-HOME-CONTRACT 2.2: one card per room type, rate plans cheapest first, cards by their cheapest rate. */
export function groupRooms(offers: AvailableOffer[]): AvailableOffer[][] {
  const map = new Map<string, AvailableOffer[]>();
  for (const o of offers) { const g = map.get(o.roomTypeId); if (g) g.push(o); else map.set(o.roomTypeId, [o]); }
  return [...map.values()].map((g) => [...g].sort((a, b) => a.totalAmount - b.totalAmount)).sort((a, b) => a[0].totalAmount - b[0].totalAmount);
}

const MEAL: Record<string, string> = { ROOM_ONLY: 'Sadece oda', BREAKFAST: 'Oda kahvaltı', BED_AND_BREAKFAST: 'Oda kahvaltı', HALF_BOARD: 'Yarım pansiyon', FULL_BOARD: 'Tam pansiyon', ALL_INCLUSIVE: 'Her şey dahil' };
export const roomMealText = (m: string | null | undefined, t: HotelT = trT): string => (m ? (MEAL[m] ? t(MEAL[m]) : m) : t('Sadece oda'));

/** Cancellation line of a rate plan: "5 gün öncesine kadar ücretsiz iptal" (free) or "İade edilmez". */
export function roomCancelLine(
  o: Pick<AvailableOffer, 'cancellationPolicy' | 'freeCancellationDaysBefore'>, checkIn: string | null | undefined, now: Date = new Date(),
  t: HotelT = trT,
): { free: boolean; text: string } {
  const policy = offerPolicyText(o.cancellationPolicy, o.freeCancellationDaysBefore, checkIn, now);
  if (policy.startsWith('İade edilmez')) return { free: false, text: t('İade edilmez') };
  // The other policy texts are fixed sentences (keys of the dictionary).
  if (!policy.endsWith('ücretsiz iptal')) return { free: false, text: t(policy) };
  const d = o.freeCancellationDaysBefore ?? 0;
  return { free: true, text: d > 0 ? t('{count} gün öncesine kadar ücretsiz iptal', { count: d }) : t('Girişe kadar ücretsiz iptal') };
}

/** "En fazla 2 yetişkin, 1 çocuk"; null when the API does not send the capacity. */
export function capacityText(o: Pick<AvailableOffer, 'maxAdults' | 'maxChildren'>, t: HotelT = trT): string | null {
  if (!o.maxAdults) return null;
  const guests = [t('{count} yetişkin', { count: o.maxAdults }), ...(o.maxChildren ? [t('{count} çocuk (bebek dahil)', { count: o.maxChildren })] : [])].join(', ');
  return t('En fazla {guests}', { guests });
}

/** Nightly price of a stay, rounded; null when the stay has no nights. */
export const nightlyAmount = (o: Pick<AvailableOffer, 'totalAmount' | 'nights'>): number | null => (o.nights > 0 ? Math.round(o.totalAmount / o.nights) : null);

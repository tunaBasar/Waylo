import type { AvailableOffer } from './hotel-stay';

/**
 * PHOTO-LED-DESIGN-CONTRACT 5.1, 5.2 and 6.3: pure helpers of the photo-led hotel detail page.
 * Port of mobile/src/features/hotel/detail.ts (same rules, same texts). No imports with runtime code: node:test transpiles it alone.
 */

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
/** Dative suffix of each month name ("Aralık'a", "Eylül'e"). */
const DATIVE = ['a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'e', 'e', 'a', 'a'];

const MEAL: Record<string, string> = {
  ROOM_ONLY: 'Sadece oda', BREAKFAST: 'Oda kahvaltı', BED_AND_BREAKFAST: 'Oda kahvaltı', HALF_BOARD: 'Yarım pansiyon',
  FULL_BOARD: 'Tam pansiyon', ALL_INCLUSIVE: 'Her şey dahil',
};
/** Meal plan text of the app's room cards ("Oda kahvaltı"). */
export const roomMealText = (m: string | null | undefined): string => (m ? MEAL[m] ?? m : 'Sadece oda');

type CancelRule = Pick<AvailableOffer, 'cancellationPolicy' | 'freeCancellationDaysBefore'>;
type PricedOffer = Pick<AvailableOffer, 'cancellationPolicy' | 'freeCancellationDaysBefore' | 'mealPlan' | 'nights' | 'totalAmount' | 'currency'>;

/** Review score word on the 5-point scale; null under 3,5 (no praise word for a weak score). */
export function ratingWord(avg: number): string | null {
  if (avg >= 4.5) return 'Harika';
  if (avg >= 4) return 'Çok iyi';
  if (avg >= 3.5) return 'İyi';
  return null;
}

export type RatingChip = { score: string; word: string | null; count: string; label: string };

/** "4,6 Harika · 642 yorum" parts from real review data; null when the hotel has no reviews. */
export function ratingChip(avg: number | null | undefined, count: number | null | undefined): RatingChip | null {
  if (avg == null || !Number.isFinite(avg) || !count || count <= 0) return null;
  const score = avg.toFixed(1).replace('.', ',');
  const word = ratingWord(avg);
  const countText = `${count} yorum`;
  return { score, word, count: countText, label: `Puan 5 üzerinden ${score}${word ? `, ${word}` : ''}, ${countText}` };
}

/** "18 Aralık'a kadar" for an ISO date. */
export function untilText(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}'${DATIVE[m - 1]} kadar`;
}

function shiftIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const localTodayIso = (now: Date) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/**
 * Last day of free cancellation (free until checkIn - N days, 00:00, so the last free day is the day before).
 * Null for non-refundable rates, a missing rule or date, or a deadline already passed.
 */
export function freeCancelLastDay(o: CancelRule, checkIn: string | null | undefined, now: Date = new Date()): string | null {
  if (o.cancellationPolicy === 'NON_REFUNDABLE' || o.freeCancellationDaysBefore == null || !checkIn || !/^\d{4}-\d{2}-\d{2}$/.test(checkIn)) return null;
  const deadline = shiftIso(checkIn, -o.freeCancellationDaysBefore);
  if (deadline <= localTodayIso(now)) return null;
  return shiftIso(deadline, -1);
}

const nightlyOf = (o: PricedOffer) => (o.nights > 0 ? o.totalAmount / o.nights : o.totalAmount);

/** Cheapest offer of the stay (by nightly price, as "Gecelik ₺X'den"), null when there is none. */
export function cheapestOffer<T extends PricedOffer>(offers: T[]): T | null {
  return offers.reduce<T | null>((best, o) => (!best || nightlyOf(o) < nightlyOf(best) ? o : best), null);
}

/** Lowest nightly price over all offers, rounded; null without offers with nights. */
export function cheapestNightly(offers: PricedOffer[]): { amount: number; currency: string } | null {
  let best: { amount: number; currency: string } | null = null;
  for (const o of offers) {
    if (o.nights <= 0) continue;
    const n = Math.round(o.totalAmount / o.nights);
    if (!best || n < best.amount) best = { amount: n, currency: o.currency };
  }
  return best;
}

/** Icon names are the app's (MaterialCommunityIcons); the web maps them to Material Symbols with FACT_ICON. */
export type FactTile = { key: 'meal' | 'cancel' | 'sea'; icon: string; title: string; detail?: string };

/** Material Symbols name of each fact tile. */
export const FACT_ICON: Record<FactTile['key'], string> = { meal: 'free_breakfast', cancel: 'verified_user', sea: 'waves' };

/**
 * Up to three fact tiles from real data only: the meal plan of the cheapest rate, free cancellation until a date of the
 * cheapest rate (when only a dearer rate has it: "Ücretsiz iptal seçeneği"), and the distance to the sea when known.
 */
export function factTiles(offers: PricedOffer[], checkIn: string | null | undefined, seaDistanceM?: number | null, now: Date = new Date()): FactTile[] {
  const tiles: FactTile[] = [];
  const cheap = cheapestOffer(offers);
  if (cheap?.mealPlan) tiles.push({ key: 'meal', icon: 'coffee-outline', title: roomMealText(cheap.mealPlan) });
  const cheapFree = cheap ? freeCancelLastDay(cheap, checkIn, now) : null;
  if (cheapFree) tiles.push({ key: 'cancel', icon: 'shield-check-outline', title: 'Ücretsiz iptal', detail: untilText(cheapFree) });
  else if (offers.some((o) => freeCancelLastDay(o, checkIn, now))) tiles.push({ key: 'cancel', icon: 'shield-check-outline', title: 'Ücretsiz iptal seçeneği' });
  if (seaDistanceM != null && Number.isFinite(seaDistanceM) && seaDistanceM >= 0) {
    const title = seaDistanceM >= 1000 ? `Denize ${(Math.round(seaDistanceM / 100) / 10).toString().replace('.', ',')} km` : `Denize ${Math.round(seaDistanceM)} m`;
    tiles.push({ key: 'sea', icon: 'waves', title });
  }
  return tiles.slice(0, 3);
}

/** Photo strip: the photos after the hero, at most `max` tiles; `more` is the count hidden behind "+N" on the last tile. */
export function photoStrip<T>(photos: T[], max = 3): { shown: T[]; more: number } {
  const rest = photos.slice(1);
  const shown = rest.slice(0, max);
  return { shown, more: rest.length - shown.length };
}

/** "₺3.150'den" (whole lira by default, "₺1.000,00'den" with `decimals`), Turkish grouping. */
export function nightlyText(n: { amount: number; currency: string }, decimals = false): string {
  const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: n.currency, ...(decimals ? {} : { maximumFractionDigits: 0 }) }).format(n.amount);
  return `${money}'den`;
}

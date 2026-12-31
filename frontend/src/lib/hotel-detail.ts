import type { AvailableOffer } from './hotel-stay';
import type { TFn } from './i18n';

/** Turkish default of `t` (type-only import above, so node:test can still transpile this file alone). */
const trT: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (all, name: string) => (values && name in values ? String(values[name]) : all));

/**
 * PHOTO-LED-DESIGN-CONTRACT 5.1, 5.2 and 6.3: pure helpers of the photo-led hotel detail page.
 * Port of mobile/src/features/hotel/detail.ts (same rules, same texts). No imports with runtime code: node:test transpiles it alone.
 */

/** "18 Aralık'a kadar" per month, a whole sentence each (the Turkish dative suffix differs by month). */
const UNTIL = [
  "{day} Ocak'a kadar", "{day} Şubat'a kadar", "{day} Mart'a kadar", "{day} Nisan'a kadar", "{day} Mayıs'a kadar", "{day} Haziran'a kadar",
  "{day} Temmuz'a kadar", "{day} Ağustos'a kadar", "{day} Eylül'e kadar", "{day} Ekim'e kadar", "{day} Kasım'a kadar", "{day} Aralık'a kadar",
];

const MEAL: Record<string, string> = {
  ROOM_ONLY: 'Sadece oda', BREAKFAST: 'Oda kahvaltı', BED_AND_BREAKFAST: 'Oda kahvaltı', HALF_BOARD: 'Yarım pansiyon',
  FULL_BOARD: 'Tam pansiyon', ALL_INCLUSIVE: 'Her şey dahil',
};
/** Meal plan text of the app's room cards ("Oda kahvaltı"). */
export const roomMealText = (m: string | null | undefined, t: TFn = trT): string => (m ? (MEAL[m] ? t(MEAL[m]) : m) : t('Sadece oda'));

type CancelRule = Pick<AvailableOffer, 'cancellationPolicy' | 'freeCancellationDaysBefore'>;
type PricedOffer = Pick<AvailableOffer, 'cancellationPolicy' | 'freeCancellationDaysBefore' | 'mealPlan' | 'nights' | 'totalAmount' | 'currency'>;

/** Review score word on the 5-point scale; null under 3,5 (no praise word for a weak score). */
export function ratingWord(avg: number, t: TFn = trT): string | null {
  if (avg >= 4.5) return t('Harika');
  if (avg >= 4) return t('Çok iyi');
  if (avg >= 3.5) return t('İyi');
  return null;
}

export type RatingChip = { score: string; word: string | null; count: string; label: string };

/** "4,6 Harika · 642 yorum" parts from real review data; null when the hotel has no reviews. Score in `locale`. */
export function ratingChip(avg: number | null | undefined, count: number | null | undefined, locale = 'tr-TR', t: TFn = trT): RatingChip | null {
  if (avg == null || !Number.isFinite(avg) || !count || count <= 0) return null;
  const score = avg.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const word = ratingWord(avg, t);
  const countText = t('{count} yorum', { count });
  const label = word
    ? t('Puan 5 üzerinden {score}, {word}, {reviews}', { score, word, reviews: countText })
    : t('Puan 5 üzerinden {score}, {reviews}', { score, reviews: countText });
  return { score, word, count: countText, label };
}

/** "18 Aralık'a kadar" for an ISO date. */
export function untilText(iso: string, t: TFn = trT): string {
  const [, m, d] = iso.split('-').map(Number);
  return t(UNTIL[m - 1], { day: d });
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
export function factTiles(offers: PricedOffer[], checkIn: string | null | undefined, seaDistanceM?: number | null, now: Date = new Date(),
  locale = 'tr-TR', t: TFn = trT): FactTile[] {
  const tiles: FactTile[] = [];
  const cheap = cheapestOffer(offers);
  if (cheap?.mealPlan) tiles.push({ key: 'meal', icon: 'coffee-outline', title: roomMealText(cheap.mealPlan, t) });
  const cheapFree = cheap ? freeCancelLastDay(cheap, checkIn, now) : null;
  if (cheapFree) tiles.push({ key: 'cancel', icon: 'shield-check-outline', title: t('Ücretsiz iptal'), detail: untilText(cheapFree, t) });
  else if (offers.some((o) => freeCancelLastDay(o, checkIn, now))) tiles.push({ key: 'cancel', icon: 'shield-check-outline', title: t('Ücretsiz iptal seçeneği') });
  if (seaDistanceM != null && Number.isFinite(seaDistanceM) && seaDistanceM >= 0) {
    const title = seaDistanceM >= 1000
      ? t('Denize {distance} km', { distance: (Math.round(seaDistanceM / 100) / 10).toLocaleString(locale) })
      : t('Denize {distance} m', { distance: Math.round(seaDistanceM) });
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

/** "₺3.150'den" (whole lira by default, "₺1.000,00'den" with `decimals`), grouping of `locale`. */
export function nightlyText(n: { amount: number; currency: string }, decimals = false, locale = 'tr-TR', t: TFn = trT): string {
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: n.currency, currencyDisplay: 'narrowSymbol', ...(decimals ? {} : { maximumFractionDigits: 0 }) }).format(n.amount);
  return t("{price}'den", { price: money });
}

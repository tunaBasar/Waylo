/**
 * D125 CAR-SEASON-PRICES-CONTRACT 4: the price lines of a car offer, hold or rental as the server computed them.
 * One line stays as today; with more than one the total stays, "günlük ortalama ₺1.320,00" and under it
 * "3 gün ₺1.200,00, 2 gün ₺1.500,00". Clients never multiply.
 * Pure, no imports: frontend/src/lib/car-price-lines.ts and mobile/src/features/cars/carPriceLines.ts are identical, keep both the same.
 */

export interface CarPriceLine { days: number; dailyRate: number; season?: string | null }

/** Same shape as TFn of the i18n module (kept local so this file stays import-free and identical on both surfaces). */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (all, k: string) => (values && k in values ? String(values[k]) : all));

/** More than one price: the screens show the average and the lines. */
export function hasSeasonLines(lines: readonly CarPriceLine[] | null | undefined): lines is readonly CarPriceLine[] {
  return Array.isArray(lines) && lines.length > 1;
}

/** "3 gün ₺1.200,00, 2 gün ₺1.500,00", or null when there is only one price. */
export function carPriceLinesText(lines: readonly CarPriceLine[] | null | undefined, money: (amount: number) => string, t: TFn = trT): string | null {
  if (!hasSeasonLines(lines)) return null;
  return lines.map(l => t('{count} gün {price}', { count: l.days, price: money(Number(l.dailyRate)) })).join(', ');
}

/** "günlük ortalama ₺1.320,00" with more than one price, else null (the screen keeps its one daily price). */
export function carAverageText(dailyRate: number, lines: readonly CarPriceLine[] | null | undefined, money: (amount: number) => string, t: TFn = trT): string | null {
  return hasSeasonLines(lines) ? t('günlük ortalama {price}', { price: money(Number(dailyRate)) }) : null;
}

/** Price of the last rental day (the extra-day note), from the server's lines; fallback without lines. */
export function lastDayRate(lines: readonly CarPriceLine[] | null | undefined, fallback: number): number {
  return Array.isArray(lines) && lines.length > 0 ? Number(lines[lines.length - 1].dailyRate) : fallback;
}

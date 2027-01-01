'use client';

import { useT } from '@/lib/i18n-context';
import { carAverageText, carPriceLinesText, type CarPriceLine } from '@/lib/car-price-lines';

/**
 * D125: under a car total, "günlük ortalama ₺1.320,00" and "3 gün ₺1.200,00, 2 gün ₺1.500,00" when the rental has more
 * than one daily price (a season); nothing with one price, the screen keeps its line as today.
 */
export function CarPriceLines({ lines, dailyRate, currency, withAverage = true, className = 'text-xs text-on-surface-variant' }: {
  lines: readonly CarPriceLine[] | null | undefined;
  /** The server's display rate (total of the days / days); left out where the screen already shows it. */
  dailyRate?: number | null;
  currency: string;
  withAverage?: boolean;
  className?: string;
}) {
  const { t, locale } = useT();
  const money = (v: number) => new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(v);
  const text = carPriceLinesText(lines, money, t);
  if (!text) return null;
  const average = withAverage && dailyRate != null ? carAverageText(dailyRate, lines, money, t) : null;
  return (
    <p className={`num ${className}`} data-testid="car-price-lines">
      {average && <span className="block">{average}</span>}
      <span className="block">{text}</span>
    </p>
  );
}

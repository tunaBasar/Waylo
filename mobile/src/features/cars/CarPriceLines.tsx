import { Text, type StyleProp, type TextStyle } from 'react-native';
import { useT } from '@/i18n/LanguageContext';
import { money } from '@/features/format';
import { carAverageText, carPriceLinesText, type CarPriceLine } from './carPriceLines';

/**
 * D125 (as web components/CarPriceLines): "günlük ortalama ₺1.320,00" and "3 gün ₺1.200,00, 2 gün ₺1.500,00" when a
 * rental has more than one daily price; nothing with one price, the screen keeps its line as today.
 */
export function CarPriceLines({ lines, dailyRate, currency, withAverage = true, style }: {
  lines: readonly CarPriceLine[] | null | undefined;
  dailyRate?: number | null;
  currency: string;
  withAverage?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const { t, locale } = useT();
  const fmt = (v: number) => money(v, currency, locale);
  const text = carPriceLinesText(lines, fmt, t);
  if (!text) return null;
  const average = withAverage && dailyRate != null ? carAverageText(dailyRate, lines, fmt, t) : null;
  return <Text style={style} testID="car-price-lines">{average ? `${average}\n${text}` : text}</Text>;
}

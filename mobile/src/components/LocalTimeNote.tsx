import { Text } from 'react-native';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';

/** i6-2: the device is not on Turkish time (UTC+3 all year): true on a phone in Berlin, false in Türkiye. */
export function deviceOffTurkeyTime(now: Date = new Date()): boolean {
  return now.getTimezoneOffset() !== -180;
}

/** One calm line on order, document and seat screen when the device is elsewhere (app twin of the web LocalTimeNote). */
export function LocalTimeNote() {
  const { t } = useT();
  const { color, type } = useTheme();
  if (!deviceOffTurkeyTime()) return null;
  return <Text testID="local-time-note" style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t('Saatler yolculuğun olduğu yerin saatidir.')}</Text>;
}

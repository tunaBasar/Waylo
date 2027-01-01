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

/**
 * i7-2: a DEADLINE (pay by, free cancellation until, offer valid until) shown in Turkish time gets the reader's own hour when
 * the device is elsewhere: " Türkiye saati (sizin saatinizle 07:45)". Empty in Türkiye, so nothing changes there.
 */
export function ownHourSuffix(instant: string | null | undefined, t: (text: string, values?: Readonly<Record<string, string | number>>) => string,
  locale: string, now: Date = new Date()): string {
  if (!instant || !deviceOffTurkeyTime(now)) return '';
  const d = new Date(instant);
  if (Number.isNaN(d.getTime())) return '';
  const own = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return ` ${t('Türkiye saati')} (${t('sizin saatinizle {time}', { time: own })})`;
}

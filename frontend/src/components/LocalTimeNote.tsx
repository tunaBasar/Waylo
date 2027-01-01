'use client';

import { useSyncExternalStore } from 'react';
import { useT } from '@/lib/i18n-context';

/** i6-2: the device is not on Turkish time (UTC+3 all year): true on a phone in Berlin, false in Türkiye and on the server. */
export function deviceOffTurkeyTime(now: Date = new Date()): boolean {
  return now.getTimezoneOffset() !== -180;
}

const subscribe = () => () => {};

/** One calm line on order, document and seat page when the device is elsewhere; nothing for people in Türkiye. */
export function LocalTimeNote({ className = 'text-xs text-on-surface-variant' }: { className?: string }) {
  const { t } = useT();
  const off = useSyncExternalStore(subscribe, () => deviceOffTurkeyTime(), () => false);
  if (!off) return null;
  return <p className={className} data-testid="local-time-note">{t('Saatler yolculuğun olduğu yerin saatidir.')}</p>;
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

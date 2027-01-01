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

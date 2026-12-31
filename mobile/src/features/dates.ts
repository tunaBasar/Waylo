/** Local-calendar date helpers. Never go through toISOString (that shifts the day by timezone). */
import { trT, type TFn } from '@/i18n/i18n';
import { getActiveLocale, isTurkishLocale } from '@/i18n/activeLocale';
const p2 = (n: number) => String(n).padStart(2, '0');

export const isoDate = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const isoLocalDateTime = (d: Date) => `${isoDate(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}:00`;

/** Today's calendar day in Europe/Istanbul (fixed UTC+3, no DST), the day the backend validates against. */
export const istanbulTodayIso = (now: Date = new Date()) => new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);

/** Istanbul today as a local-midnight Date (what date-only pickers need as minimumDate), independent of the device timezone. */
export function istanbulToday(now: Date = new Date()): Date {
  const [y, m, d] = istanbulTodayIso(now).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(base: Date, n: number): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + n, base.getHours(), base.getMinutes());
  return d;
}

/** "2026-12-01" -> local Date at midnight, null if malformed. */
export function parseIsoDate(s: string): Date | null {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}

export const fmtDate = (d: Date, locale: string = getActiveLocale()) => (isTurkishLocale(locale)
  ? `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}` : `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`);
export const fmtTime = (d: Date) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

/** Returns an error message or null. Dates are ISO yyyy-mm-dd, `today` injectable for tests. */
export function validateStayDates(checkIn: string, checkOut: string, today: Date = istanbulToday(), t: TFn = trT): string | null {
  const a = parseIsoDate(checkIn);
  const b = parseIsoDate(checkOut);
  if (!a || !b) return t('Geçerli tarih seçin.');
  if (a < new Date(today.getFullYear(), today.getMonth(), today.getDate())) return t('Giriş tarihi geçmişte olamaz.');
  if (b <= a) return t('Çıkış tarihi giriş tarihinden sonra olmalı.');
  return null;
}

export function validateRentalTimes(pickupAt: Date, returnAt: Date, now: Date = new Date(), t: TFn = trT): string | null {
  if (pickupAt.getTime() < now.getTime()) return t('Alış zamanı geçmişte olamaz.');
  if (returnAt.getTime() <= pickupAt.getTime()) return t('Teslim zamanı alıştan sonra olmalı.');
  return null;
}

// Travel time helpers (contract 23.1). Pure: the device time zone never matters.
import { trT, type TFn } from '@/i18n/i18n';
const HAS_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/i;
const TR_OFFSET_MS = 3 * 3600 * 1000; // Turkey has no DST

function parse(s: string): number {
  return Date.parse(HAS_OFFSET.test(s) ? s : `${s}Z`);
}

export function travelMinutes(dep: string, arr: string): number {
  const d = parse(dep);
  const a = parse(arr);
  if (Number.isNaN(d) || Number.isNaN(a)) return 0;
  return Math.max(0, Math.round((a - d) / 60000));
}

export function durationText(min: number, t: TFn = trT): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return t('{minutes} dk', { minutes: r });
  return r === 0 ? t('{hours} sa', { hours: h }) : t('{hours} sa {minutes} dk', { hours: h, minutes: r });
}

function dayNumber(ms: number): number {
  return Math.floor(ms / 86400000);
}

/** Istanbul arrival clock HH:mm: instants shift to UTC+3, wall-clock strings are taken as written. */
function arrivalClock(arr: string): string {
  if (!HAS_OFFSET.test(arr)) return arr.slice(11, 16);
  const shifted = new Date(parse(arr) + TR_OFFSET_MS);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Order card line such as 'Varış 13:10 · 1 sa 25 dk · Aktarmasız'; null when the times are missing, unparsable or not increasing. */
export function orderTravelText(dep: string | null | undefined, arr: string | null | undefined, kind: 'flight' | 'bus', t: TFn = trT): string | null {
  if (!dep || !arr) return null;
  if (Number.isNaN(parse(dep)) || Number.isNaN(parse(arr))) return null;
  const minutes = travelMinutes(dep, arr);
  if (minutes <= 0) return null;
  const nextDay = arrivalDayOffset(dep, arr, kind === 'flight') > 0;
  const v = { time: arrivalClock(arr), duration: durationText(minutes, t) };
  if (nextDay) return kind === 'flight' ? t('Varış {time} (ertesi gün) · {duration} · Aktarmasız', v) : t('Varış {time} (ertesi gün) · {duration}', v);
  return kind === 'flight' ? t('Varış {time} · {duration} · Aktarmasız', v) : t('Varış {time} · {duration}', v);
}

/** Whole days between the Istanbul calendar dates. `istanbul` true for instants (flights), false for bus wall-clock strings. */
export function arrivalDayOffset(dep: string, arr: string, istanbul = true): number {
  const d = parse(dep);
  const a = parse(arr);
  if (Number.isNaN(d) || Number.isNaN(a)) return 0;
  const shift = istanbul && HAS_OFFSET.test(dep) && HAS_OFFSET.test(arr) ? TR_OFFSET_MS : 0;
  return Math.max(0, dayNumber(a + shift) - dayNumber(d + shift));
}

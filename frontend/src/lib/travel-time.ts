const HAS_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/i;
const ISTANBUL_SHIFT_MS = 3 * 3600 * 1000; // Turkey has no DST

// DECISIONS-3112-CONTRACT 9.3: text functions take `t` last; the inline default keeps this file import-free and Turkish.
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

function parse(s: string): number {
  return Date.parse(HAS_OFFSET.test(s) ? s : `${s}Z`);
}

/** Whole minutes between departure and arrival; strings without an offset are read as UTC so the device zone never matters. */
export function travelMinutes(dep: string, arr: string): number {
  return Math.round((parse(arr) - parse(dep)) / 60000);
}

/** "45 dk", "1 sa", "1 sa 25 dk". */
export function durationText(min: number, t: TFn = trT): string {
  const total = Math.max(0, Math.round(min));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return t('{minutes} dk', { minutes: m });
  return m === 0 ? t('{hours} sa', { hours: h }) : t('{hours} sa {minutes} dk', { hours: h, minutes: m });
}

function dayNumber(s: string): number {
  if (HAS_OFFSET.test(s)) return Math.floor((Date.parse(s) + ISTANBUL_SHIFT_MS) / 86400000);
  const [y, mo, d] = s.slice(0, 10).split('-').map(Number);
  return Math.floor(Date.UTC(y, mo - 1, d) / 86400000);
}

/** Whole days between the Istanbul calendar dates of departure and arrival (0 = same day). */
export function arrivalDayOffset(dep: string, arr: string): number {
  return dayNumber(arr) - dayNumber(dep);
}

/** Arrival HH:mm in Istanbul time, read from the offset-aware instant or from the wall clock string. */
function arrivalClock(arr: string): string {
  if (HAS_OFFSET.test(arr)) {
    const d = new Date(Date.parse(arr) + ISTANBUL_SHIFT_MS);
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  return arr.slice(11, 16);
}

/** Order card line such as "Varis 13:10 · 1 sa 25 dk · Aktarmasiz"; null when the times are missing or unusable. */
export function orderTravelText(
  dep: string | null | undefined,
  arr: string | null | undefined,
  kind: 'flight' | 'bus',
  t: TFn = trT,
): string | null {
  if (!dep || !arr) return null;
  if (Number.isNaN(parse(dep)) || Number.isNaN(parse(arr))) return null;
  const min = travelMinutes(dep, arr);
  if (min <= 0) return null;
  const values = { time: arrivalClock(arr), duration: durationText(min, t) };
  const nextDay = arrivalDayOffset(dep, arr) > 0;
  // Whole sentences per case (glossary): next day and the flight's "Aktarmasız" are not glued on.
  if (kind === 'flight') {
    return nextDay ? t('Varış {time} (ertesi gün) · {duration} · Aktarmasız', values) : t('Varış {time} · {duration} · Aktarmasız', values);
  }
  return nextDay ? t('Varış {time} (ertesi gün) · {duration}', values) : t('Varış {time} · {duration}', values);
}
/** The flight of an order item as the order answer carries it (i6: local hours at each airport, segments). */
export interface OrderFlightTimes {
  departureAt?: string | null; arrivalAt?: string | null; departureLocal?: string | null; arrivalLocal?: string | null;
  segments?: { departureLocal?: string | null; arrivalLocal?: string | null }[] | null;
}

/**
 * hog 01.01 (order #353e22f8): order card line of a flight. The arrival hour is the arrival airport's own hour (local
 * fields or the segments; an own flight without zone is its wall clock, an own flight's instant is Turkish time), "ertesi
 * gün" follows the two airports' dates, the duration comes from the instants, `stops` is the offer page's text
 * ("Aktarmasız", "1 aktarma (BCN, 10 sa 30 dk)"). Without a known local hour no arrival hour is shown. Null when the
 * instants are missing or not increasing.
 */
export function orderFlightText(f: OrderFlightTimes, stops: string, own: boolean, t: TFn = trT): string | null {
  const dep = f.departureAt, arr = f.arrivalAt;
  if (!dep || !arr || Number.isNaN(parse(dep)) || Number.isNaN(parse(arr))) return null;
  const minutes = Math.round((parse(arr) - parse(dep)) / 60000);
  if (minutes <= 0) return null;
  const segs = f.segments ?? [];
  const wall = (s: string) => (HAS_OFFSET.test(s) ? null : s);
  const turkish = (s: string) => (own && HAS_OFFSET.test(s) ? new Date(parse(s) + 3 * 3600 * 1000).toISOString().slice(0, 16) : null);
  const depLocal = f.departureLocal || segs[0]?.departureLocal || wall(dep) || turkish(dep);
  const arrLocal = f.arrivalLocal || segs[segs.length - 1]?.arrivalLocal || wall(arr) || turkish(arr);
  const duration = durationText(minutes, t);
  // hog 01.01: empty `stops` (an old supplier order without segments) leaves the stops out instead of guessing
  if (!arrLocal || arrLocal.length < 16) return stops ? t('{duration} · {stops}', { duration, stops }) : duration;
  const v = { time: arrLocal.slice(11, 16), duration, stops };
  const nextDay = !!depLocal && arrLocal.slice(0, 10) > depLocal.slice(0, 10);
  if (!stops) return nextDay ? t('Varış {time} (ertesi gün) · {duration}', v) : t('Varış {time} · {duration}', v);
  return nextDay ? t('Varış {time} (ertesi gün) · {duration} · {stops}', v) : t('Varış {time} · {duration} · {stops}', v);
}

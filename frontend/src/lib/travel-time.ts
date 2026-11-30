const HAS_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/i;
const ISTANBUL_SHIFT_MS = 3 * 3600 * 1000; // Turkey has no DST

function parse(s: string): number {
  return Date.parse(HAS_OFFSET.test(s) ? s : `${s}Z`);
}

/** Whole minutes between departure and arrival; strings without an offset are read as UTC so the device zone never matters. */
export function travelMinutes(dep: string, arr: string): number {
  return Math.round((parse(arr) - parse(dep)) / 60000);
}

/** "45 dk", "1 sa", "1 sa 25 dk". */
export function durationText(min: number): string {
  const total = Math.max(0, Math.round(min));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} dk`;
  return m === 0 ? `${h} sa` : `${h} sa ${m} dk`;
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

// Travel time helpers (contract 23.1). Pure: the device time zone never matters.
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

export function durationText(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} dk`;
  return r === 0 ? `${h} sa` : `${h} sa ${r} dk`;
}

function dayNumber(ms: number): number {
  return Math.floor(ms / 86400000);
}

/** Whole days between the Istanbul calendar dates. `istanbul` true for instants (flights), false for bus wall-clock strings. */
export function arrivalDayOffset(dep: string, arr: string, istanbul = true): number {
  const d = parse(dep);
  const a = parse(arr);
  if (Number.isNaN(d) || Number.isNaN(a)) return 0;
  const shift = istanbul && HAS_OFFSET.test(dep) && HAS_OFFSET.test(arr) ? TR_OFFSET_MS : 0;
  return Math.max(0, dayNumber(a + shift) - dayNumber(d + shift));
}

export const MAX_ROOMS = 10;
export const MAX_ADULTS = 20;
/** 13.7: adults of the "Otel" form: at least one per room, at most min(20, rooms x 4). */
export const maxAdultsFor = (rooms: number): number => Math.min(MAX_ADULTS, rooms * MAX_ADULTS_PER_ROOM);
export const MAX_ADULTS_PER_ROOM = 4;
export const MAX_CHILDREN = 6;
export const MAX_CHILD_AGE = 17;

export function clampInt(v: number, min: number, max: number) { return Math.min(max, Math.max(min, Math.trunc(v) || min)); }

/** Resize children ages list, new children default to age 5. */
export function resizeChildren(ages: number[], count: number): number[] {
  const n = clampInt(count, 0, MAX_CHILDREN);
  return n <= ages.length ? ages.slice(0, n) : [...ages, ...Array(n - ages.length).fill(5)];
}

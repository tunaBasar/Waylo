/** Remaining whole seconds until an ISO instant (rounded up so 0:00 only shows once truly expired). */
export function secondsLeft(until: string, now: number): number | null {
  const t = Date.parse(until);
  if (Number.isNaN(t)) return null;
  const ms = t - now;
  if (ms <= 0) return 0;
  return Math.ceil(ms / 1000);
}

/** mm:ss under an hour, "N sa M dk" from an hour on. Null for expired or invalid input. */
export function formatCountdown(until: string, now: number): string | null {
  const s = secondsLeft(until, now);
  if (s == null || s <= 0) return null;
  // PERSONA-FIXES 8.7: an hour or more reads "23 sa 58 dk", not "1438:35".
  if (s >= 3600) return `${Math.floor(s / 3600)} sa ${Math.floor((s % 3600) / 60)} dk`;
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

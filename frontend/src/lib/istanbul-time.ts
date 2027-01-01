/**
 * Turkish time for panel dates (w1-operasyon 01.01.2027: an upload at 02:27 Turkish time showed "Yüklendi 31.12.2026",
 * cut from the UTC timestamp). Turkey keeps UTC+3 all year. Import-free: test/istanbul-time.test.mjs loads it alone.
 */

const pad = (n: number) => String(n).padStart(2, '0');

function shifted(ms: number): Date {
  return new Date(ms + 3 * 3_600_000);
}

/** Today in Turkey as yyyy-MM-dd (not new Date().toISOString().slice(0, 10), which is yesterday until 03:00). */
export function todayInIstanbul(now: Date = new Date()): string {
  const t = shifted(now.getTime());
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** "01.01.2027 02:27" in Turkish time from an instant (ISO with Z or offset); '' when empty or unreadable. */
export function istanbulDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const t = shifted(ms);
  return `${pad(t.getUTCDate())}.${pad(t.getUTCMonth() + 1)}.${t.getUTCFullYear()} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

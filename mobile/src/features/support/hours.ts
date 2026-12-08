/**
 * Support hours and reply target (SUPPORT-HOURS-CONTRACT.md section 1). Same rules and texts as the web file
 * frontend/src/lib/support-hours.ts. Monday to Friday 09.00-18.00 Europe/Istanbul (fixed UTC+3); public holidays are
 * not modelled (documented assumption).
 */
export const SUPPORT_OPEN_HOUR = 9;
export const SUPPORT_CLOSE_HOUR = 18;
export const REPLY_TARGET_WORKING_HOURS = 24;

export const SUPPORT_HOURS_TEXT =
  'Destek ekibimiz hafta içi 09.00-18.00 arasında çalışır. Taleplerinize en geç 24 iş saati içinde yanıt veririz.';
export const OUT_OF_HOURS_NOTE = 'Şu an mesai dışındayız; talebiniz ilk iş saatinde ele alınacak.';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

function ist(ms: number): Date {
  return new Date(ms + 3 * HOUR_MS);
}

function isWorkDay(d: Date): boolean {
  const dow = d.getUTCDay();
  return dow >= 1 && dow <= 5;
}

/** "Talebiniz alındı (#no). Beklenen yanıt: bugün 18.00'e kadar." / "yarın" / "pazartesi", plus the out-of-hours note. */
export function expectedReplyText(created: Date, caseNo: string): string {
  const t = ist(created.getTime());
  const dow = t.getUTCDay();
  const h = t.getUTCHours() + t.getUTCMinutes() / 60;
  const working = isWorkDay(t) && h >= SUPPORT_OPEN_HOUR && h < SUPPORT_CLOSE_HOUR;
  let when: string;
  if (isWorkDay(t) && h < SUPPORT_CLOSE_HOUR) when = "bugün 18.00'e kadar";
  else if (dow >= 1 && dow <= 4) when = 'yarın';
  else when = 'pazartesi';
  const base = `Talebiniz alındı (#${caseNo}). Beklenen yanıt: ${when}.`;
  return working ? base : `${base} ${OUT_OF_HOURS_NOTE}`;
}

/** Working minutes between two instants (Istanbul, Monday to Friday 09.00-18.00). */
export function workingMinutesBetween(from: Date, to: Date): number {
  const end = to.getTime();
  const cursor = from.getTime();
  if (end <= cursor) return 0;
  let total = 0;
  let dayStart = Math.floor((cursor + 3 * HOUR_MS) / DAY_MS) * DAY_MS - 3 * HOUR_MS;
  while (dayStart < end) {
    if (isWorkDay(ist(dayStart + HOUR_MS))) {
      const a = Math.max(dayStart + SUPPORT_OPEN_HOUR * HOUR_MS, cursor);
      const b = Math.min(dayStart + SUPPORT_CLOSE_HOUR * HOUR_MS, end);
      if (b > a) total += (b - a) / 60_000;
    }
    dayStart += DAY_MS;
  }
  return Math.round(total);
}

export function isDelayed(status: string, waitingSince: string, now: Date = new Date()): boolean {
  if (status !== 'OPEN') return false;
  return workingMinutesBetween(new Date(waitingSince), now) > REPLY_TARGET_WORKING_HOURS * 60;
}

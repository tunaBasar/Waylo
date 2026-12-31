import { trT, type TFn } from './i18n';
/**
 * Support hours and reply target (SUPPORT-HOURS-CONTRACT.md section 1). Pure helpers, no imports, so node tests can
 * load this file. Working hours: Monday to Friday 09.00-18.00 Europe/Istanbul (fixed UTC+3, no DST). Public holidays
 * are not modelled: every Monday to Friday counts as a working day (documented assumption of the contract).
 */
type TFn = (text: string, values?: Record<string, string | number>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export const SUPPORT_OPEN_HOUR = 9;
export const SUPPORT_CLOSE_HOUR = 18;
export const REPLY_TARGET_WORKING_HOURS = 24;

export const supportHoursText = (t: TFn = trT) => t('Destek ekibimiz hafta içi 09.00-18.00 arasında çalışır. Taleplerinize en geç 24 iş saati içinde yanıt veririz.');
export const SUPPORT_HOURS_TEXT = supportHoursText();
export const outOfHoursNote = (t: TFn = trT) => t('Şu an mesai dışındayız; talebiniz ilk iş saatinde ele alınacak.');
export const OUT_OF_HOURS_NOTE = outOfHoursNote();

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Istanbul wall clock of an instant, shifted so the UTC getters read Istanbul time. */
function ist(ms: number): Date {
  return new Date(ms + 3 * HOUR_MS);
}

function isWorkDay(d: Date): boolean {
  const dow = d.getUTCDay();
  return dow >= 1 && dow <= 5;
}

export function isWorkingNow(now: Date = new Date()): boolean {
  const t = ist(now.getTime());
  const h = t.getUTCHours() + t.getUTCMinutes() / 60;
  return isWorkDay(t) && h >= SUPPORT_OPEN_HOUR && h < SUPPORT_CLOSE_HOUR;
}

/**
 * "Talebiniz alındı (#no). Beklenen yanıt: bugün 18.00'e kadar." Weekday in hours or before opening: today until
 * 18.00; weekday after closing Monday to Thursday: yarın; Friday after closing and the weekend: pazartesi.
 * Outside working hours the "mesai dışındayız" note is added.
 */
export function expectedReplyText(created: Date, caseNo: string, t: TFn = trT): string {
  const at = ist(created.getTime());
  const dow = at.getUTCDay();
  const h = at.getUTCHours() + at.getUTCMinutes() / 60;
  const working = isWorkDay(at) && h >= SUPPORT_OPEN_HOUR && h < SUPPORT_CLOSE_HOUR;
  let when: string;
  if (isWorkDay(at) && h < SUPPORT_CLOSE_HOUR) when = t("bugün 18.00'e kadar");
  else if (dow >= 1 && dow <= 4) when = t('yarın');
  else when = t('pazartesi');
  const base = t('Talebiniz alındı (#{caseNo}). Beklenen yanıt: {when}.', { caseNo, when });
  return working ? base : `${base} ${outOfHoursNote(t)}`;
}

/** Working minutes between two instants (Istanbul, Monday to Friday 09.00-18.00). */
export function workingMinutesBetween(from: Date, to: Date): number {
  const end = to.getTime();
  const cursor = from.getTime();
  if (end <= cursor) return 0;
  let total = 0;
  // start of the Istanbul day of `from`, as a UTC-shifted timestamp
  let dayStart = Math.floor((cursor + 3 * HOUR_MS) / DAY_MS) * DAY_MS - 3 * HOUR_MS;
  while (dayStart < end) {
    if (isWorkDay(ist(dayStart + HOUR_MS))) {
      const open = dayStart + SUPPORT_OPEN_HOUR * HOUR_MS;
      const close = dayStart + SUPPORT_CLOSE_HOUR * HOUR_MS;
      const a = Math.max(open, cursor);
      const b = Math.min(close, end);
      if (b > a) total += (b - a) / 60_000;
    }
    dayStart += DAY_MS;
  }
  return Math.round(total);
}

/** "Gecikti": the case still waits for a reply (OPEN) for more than 24 working hours since the last customer message. */
export function isDelayed(status: string, waitingSince: string, now: Date = new Date()): boolean {
  if (status !== 'OPEN') return false;
  return workingMinutesBetween(new Date(waitingSince), now) > REPLY_TARGET_WORKING_HOURS * 60;
}

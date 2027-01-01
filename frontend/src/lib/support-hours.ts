type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);
/**
 * Support hours and reply target (SUPPORT-HOURS-CONTRACT.md section 1). Pure helpers, no imports, so node tests can
 * load this file. Working hours: Monday to Friday 09.00-18.00 Europe/Istanbul (fixed UTC+3, no DST), public
 * holidays closed, arife days until 13.00. Twin: mobile/src/features/support/hours.ts.
 */
export const SUPPORT_OPEN_HOUR = 9;
export const SUPPORT_CLOSE_HOUR = 18;
export const REPLY_TARGET_WORKING_HOURS = 24;

export const supportHoursText = (t: TFn) => t('Destek ekibimiz hafta içi 09.00-18.00 arasında çalışır. Taleplerinize en geç 24 iş saati içinde yanıt veririz.');
const outOfHoursNote = (t: TFn) => t('Şu an mesai dışındayız; talebiniz ilk iş saatinde ele alınacak.');
export const SUPPORT_HOURS_TEXT = supportHoursText(trT);
export const OUT_OF_HOURS_NOTE = outOfHoursNote(trT);

/**
 * Public holidays (Law 2429). Value: 0 = closed all day, 13 = half day (arife, closed from 13.00).
 * Fixed dates repeat every year. Religious holidays from the Diyanet calendar as published in the press
 * (2027: Ramazan 9-11 Mart, arife 8 Mart; Kurban 16-19 Mayıs, arife 15 Mayıs. 2028: Ramazan 26-28 Şubat,
 * arife 25 Şubat; Kurban 5-8 Mayıs, arife 4 Mayıs). Years after 2028: add them here; until then only the fixed
 * dates count.
 */
const FIXED_HOLIDAYS: Readonly<Record<string, number>> = {
  '01-01': 0, '04-23': 0, '05-01': 0, '05-19': 0, '07-15': 0, '08-30': 0, '10-28': 13, '10-29': 0,
};
const RELIGIOUS_HOLIDAYS: Readonly<Record<string, number>> = {
  '2027-03-08': 13, '2027-03-09': 0, '2027-03-10': 0, '2027-03-11': 0,
  '2027-05-15': 13, '2027-05-16': 0, '2027-05-17': 0, '2027-05-18': 0, '2027-05-19': 0,
  '2028-02-25': 13, '2028-02-26': 0, '2028-02-27': 0, '2028-02-28': 0,
  '2028-05-04': 13, '2028-05-05': 0, '2028-05-06': 0, '2028-05-07': 0, '2028-05-08': 0,
};

/** y5 (Okan): the name of a closed day, so "mesai dışındayız" on a Friday says why ("Bugün resmî tatil (Yılbaşı)"). */
const HOLIDAY_NAMES: Readonly<Record<string, string>> = {
  '01-01': 'Yılbaşı', '04-23': 'Ulusal Egemenlik ve Çocuk Bayramı', '05-01': 'Emek ve Dayanışma Günü',
  '05-19': 'Atatürk\'ü Anma, Gençlik ve Spor Bayramı', '07-15': 'Demokrasi ve Millî Birlik Günü', '08-30': 'Zafer Bayramı',
  '10-28': 'Cumhuriyet Bayramı arifesi', '10-29': 'Cumhuriyet Bayramı',
  '2027-03-08': 'Ramazan Bayramı arifesi', '2027-03-09': 'Ramazan Bayramı', '2027-03-10': 'Ramazan Bayramı', '2027-03-11': 'Ramazan Bayramı',
  '2027-05-15': 'Kurban Bayramı arifesi', '2027-05-16': 'Kurban Bayramı', '2027-05-17': 'Kurban Bayramı', '2027-05-18': 'Kurban Bayramı', '2027-05-19': 'Kurban Bayramı',
  '2028-02-25': 'Ramazan Bayramı arifesi', '2028-02-26': 'Ramazan Bayramı', '2028-02-27': 'Ramazan Bayramı', '2028-02-28': 'Ramazan Bayramı',
  '2028-05-04': 'Kurban Bayramı arifesi', '2028-05-05': 'Kurban Bayramı', '2028-05-06': 'Kurban Bayramı', '2028-05-07': 'Kurban Bayramı', '2028-05-08': 'Kurban Bayramı',
};

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const WEEKDAYS = ['pazar', 'pazartesi', 'salı', 'çarşamba', 'perşembe', 'cuma', 'cumartesi'];

/** Istanbul wall clock of an instant (fixed UTC+3), shifted so the UTC getters read Istanbul time. */
function ist(ms: number): Date {
  return new Date(ms + 3 * HOUR_MS);
}

/** Start (UTC ms) of the Istanbul day that contains `ms`. */
function dayStartOf(ms: number): number {
  return Math.floor((ms + 3 * HOUR_MS) / DAY_MS) * DAY_MS - 3 * HOUR_MS;
}

/** Closing hour of an Istanbul day, or null when support is closed all day (weekend or holiday). */
function closeHourOf(dayStart: number): number | null {
  const d = ist(dayStart + HOUR_MS);
  const dow = d.getUTCDay();
  if (dow === 0 || dow === 6) return null;
  const iso = d.toISOString().slice(0, 10);
  const h = RELIGIOUS_HOLIDAYS[iso] ?? FIXED_HOLIDAYS[iso.slice(5)];
  if (h === 0) return null;
  return h ?? SUPPORT_CLOSE_HOUR;
}

/** True on a weekday that is not a full public holiday. */
export function isWorkDay(day: Date): boolean {
  return closeHourOf(dayStartOf(day.getTime())) !== null;
}

export function isWorkingNow(now: Date = new Date()): boolean {
  const ms = now.getTime();
  const start = dayStartOf(ms);
  const close = closeHourOf(start);
  return close !== null && ms >= start + SUPPORT_OPEN_HOUR * HOUR_MS && ms < start + close * HOUR_MS;
}

const hh = (h: number, t: TFn) => t('{hour}.00', { hour: String(h).padStart(2, '0') });

/**
 * One reply-time sentence after a case is created, holidays included. In hours: "bugün 18.00'e kadar" (13.00 on
 * an arife). Outside hours it names the day the team starts again: "bugün" (before 09.00), "yarın", a weekday, or
 * a weekday with the date when it is a week or more away.
 */
export function expectedReplyText(created: Date, caseNo: string, t: TFn = trT): string {
  const ms = created.getTime();
  const today = dayStartOf(ms);
  const base = t('Talebiniz alındı (#{caseNo}).', { caseNo });
  if (isWorkingNow(created)) {
    const close = closeHourOf(today) ?? SUPPORT_CLOSE_HOUR;
    return `${base} ${t('Ekibimiz şu an çalışıyor; yanıtı genellikle bugün {close} saatine kadar veririz.', { close: hh(close, t) })}`;
  }
  for (let i = 0; i < 21; i++) {
    const day = today + i * DAY_MS;
    const close = closeHourOf(day);
    if (close === null || day + SUPPORT_OPEN_HOUR * HOUR_MS <= ms && i === 0) continue;
    const d = ist(day + HOUR_MS);
    const name = t(WEEKDAYS[d.getUTCDay()]);
    const when = i === 0 ? t('bugün') : i === 1 ? t('yarın') : i < 7 ? name
      : `${name} (${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')})`;
    const todayIso = ist(today + HOUR_MS).toISOString().slice(0, 10);
    const holiday = HOLIDAY_NAMES[todayIso] ?? HOLIDAY_NAMES[todayIso.slice(5)];
    const why = holiday && (RELIGIOUS_HOLIDAYS[todayIso] ?? FIXED_HOLIDAYS[todayIso.slice(5)]) === 0 // a full holiday, not an arife
      ? ` ${t('Bugün resmî tatil ({name}).', { name: t(holiday) })}` : '';
    return `${base}${why} ${t('Şu an mesai dışındayız; ekibimiz {when} 09.00\'da başlar ve yanıtı genellikle o gün {close} saatine kadar verir.', { when, close: hh(close, t) })}`;
  }
  return base;
}

/** Working minutes between two instants (Istanbul, working days 09.00 until closing, holidays skipped). */
export function workingMinutesBetween(from: Date, to: Date): number {
  const end = to.getTime();
  const cursor = from.getTime();
  if (end <= cursor) return 0;
  let total = 0;
  for (let day = dayStartOf(cursor); day < end; day += DAY_MS) {
    const close = closeHourOf(day);
    if (close === null) continue;
    const a = Math.max(day + SUPPORT_OPEN_HOUR * HOUR_MS, cursor);
    const b = Math.min(day + close * HOUR_MS, end);
    if (b > a) total += (b - a) / 60_000;
  }
  return Math.round(total);
}

/** "Gecikti": the case still waits for a reply (OPEN) for more than 24 working hours since the last customer message. */
export function isDelayed(status: string, waitingSince: string, now: Date = new Date()): boolean {
  if (status !== 'OPEN') return false;
  return workingMinutesBetween(new Date(waitingSince), now) > REPLY_TARGET_WORKING_HOURS * 60;
}

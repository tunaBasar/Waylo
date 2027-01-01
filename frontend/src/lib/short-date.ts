/**
 * Short dates in the language of the page (I18N-GLOSSARY "Dates": en-GB "Mon 5 Jan", 31/12/2026). Turkish output stays
 * "17.01", "17.01.2027" and "Paz 17.01". Pure and import-free; twin of mobile/src/features/shortDate.ts.
 * `iso` is a calendar day ("2027-01-17", a time after it is ignored).
 */

const TR_DAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const p2 = (n: number) => String(n).padStart(2, '0');

const ymd = (iso: string): [number, number, number] | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
const isTr = (locale: string) => !locale || locale.toLowerCase().startsWith('tr');
const intl = (locale: string, o: Intl.DateTimeFormatOptions, p: [number, number, number]) =>
  new Intl.DateTimeFormat(locale.toLowerCase().startsWith('en') ? 'en-GB' : locale, { ...o, timeZone: 'UTC' }).format(new Date(Date.UTC(p[0], p[1] - 1, p[2])));

/** "17.01" in Turkish, "17 Jan" in English. */
export function dayMonthText(iso: string, locale = 'tr-TR'): string {
  const p = ymd(iso);
  if (!p) return iso;
  return isTr(locale) ? `${p2(p[2])}.${p2(p[1])}` : intl(locale, { day: 'numeric', month: 'short' }, p);
}

/** "17.01.2027" in Turkish, "17/01/2027" in English. */
export function dayMonthYearText(iso: string, locale = 'tr-TR'): string {
  const p = ymd(iso);
  if (!p) return iso;
  return isTr(locale) ? `${p2(p[2])}.${p2(p[1])}.${p[0]}` : intl(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }, p);
}

/** "Paz 17.01" in Turkish, "Sun 17 Jan" in English (fare strip chips). */
export function weekdayDayMonthText(iso: string, locale = 'tr-TR'): string {
  const p = ymd(iso);
  if (!p) return iso;
  if (!isTr(locale)) return intl(locale, { weekday: 'short', day: 'numeric', month: 'short' }, p).replace(',', '');
  return `${TR_DAYS_SHORT[new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()]} ${p2(p[2])}.${p2(p[1])}`;
}

const TR_MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/** i7-6: "10 Şubat 2027" in Turkish, "10 February 2027" in English. */
export function longDateText(iso: string, locale = 'tr-TR'): string {
  const p = ymd(iso);
  if (!p) return iso;
  return isTr(locale) ? `${p[2]} ${TR_MONTHS[p[1] - 1]} ${p[0]}` : intl(locale, { day: 'numeric', month: 'long', year: 'numeric' }, p);
}

/**
 * i7-6: date and hour in one form per language: "10.02.2027 14:30" / "10/02/2027 14:30". A local time without offset
 * ("2027-02-10T14:30[:00]") is shown as written; an instant (Z or offset) in Türkiye time (UTC+3 all year).
 */
export function dateTimeText(value: string | null | undefined, locale = 'tr-TR'): string {
  if (!value) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(value);
  if (!m) return value;
  let day = `${m[1]}-${m[2]}-${m[3]}`;
  let hm = `${m[4]}:${m[5]}`;
  if (m[6]) {
    const ms = Date.parse(value);
    if (Number.isNaN(ms)) return value;
    const d = new Date(ms + 3 * 3_600_000);
    day = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
    hm = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
  }
  return `${dayMonthYearText(day, locale)} ${hm}`;
}

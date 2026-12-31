/**
 * PERSONA-FIXES 8.8 / CAR-RENTAL-CONTRACT: a car is charged per started 24-hour block, ceil(minutes / 1440), at least 1.
 * Pure, no imports: lane web-musteri keeps an identical copy (frontend), keep both the same.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Same shape as TFn of the i18n module (kept local so this file stays import-free and identical on both surfaces). */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (all, k: string) => (values && k in values ? String(values[k]) : all));

/** Charged days between pickup and return: every started 24 hours counts. */
export function rentalDays(pickupAt: Date, returnAt: Date): number {
  const ms = returnAt.getTime() - pickupAt.getTime();
  if (!(ms > 0)) return 1;
  return Math.max(1, Math.ceil(Math.round(ms / 60000) / 1440));
}

const p2 = (n: number): string => String(n).padStart(2, '0');

/**
 * Note when the return hour starts one more day, else null:
 * "6 gün ücretlenir. 30.01 saat 09:30 veya öncesinde bırakırsanız 5 gün ödersiniz."
 * (no Turkish suffix after the hour, it would have to fit the number).
 */
export function extraDayNote(pickupAt: Date, returnAt: Date, t: TFn = trT): string | null {
  const days = rentalDays(pickupAt, returnAt);
  const minutes = Math.round((returnAt.getTime() - pickupAt.getTime()) / 60000);
  if (days < 2 || minutes % 1440 === 0) return null;
  const latest = new Date(pickupAt.getTime() + (days - 1) * DAY_MS);
  // I18N-GLOSSARY dates: "30.01" in Turkish, "30 Jan" in English (the dictionary answers "Ocak" in Turkish only)
  const date = t('Ocak') === 'Ocak' ? `${p2(latest.getDate())}.${p2(latest.getMonth() + 1)}`
    : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(latest);
  const time = `${p2(latest.getHours())}:${p2(latest.getMinutes())}`;
  return `${t('{count} gün ücretlenir.', { count: days })} ${t('{date} saat {time} veya öncesinde bırakırsanız {count} gün ödersiniz.', { date, time, count: days - 1 })}`;
}

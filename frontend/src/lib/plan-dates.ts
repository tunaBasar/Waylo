/**
 * Topic 2: exact dates in the Tatil search. The home planner's "Tarihler belli" chip asks check-in and check-out; the
 * plan page then searches just that stay (discover from = check-in, days = nights) and the chosen hotel opens with the
 * dates already set. Twin: mobile/src/features/plan/planDates.ts (same code).
 */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_EXACT_NIGHTS = 30;
/** The home planner's "Ne zaman?" value of the "Tarihler belli" chip (the window chips are offsets 0, 30, 60). */
export const EXACT_OFFSET = -1;

const dayMs = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

export function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((dayMs(checkOut) - dayMs(checkIn)) / 86400000);
}

/** The check-out of the address when it is a valid day 1..30 nights after `from`, else null (window search). */
export function parseTo(v: string | null | undefined, from: string): string | null {
  if (!v || !ISO.test(v) || !ISO.test(from)) return null;
  const n = nightsBetween(from, v);
  return n >= 1 && n <= MAX_EXACT_NIGHTS ? v : null;
}

/** Problem of the two fields, or null. */
export function exactDatesProblem(checkIn: string, checkOut: string, today: string, t: TFn = trT): string | null {
  if (!checkIn || !checkOut) return t('Giriş ve çıkış tarihini seçin.');
  if (checkIn < today) return t('Giriş tarihi bugünden önce olamaz.');
  const n = nightsBetween(checkIn, checkOut);
  if (n < 1) return t('Çıkış, girişten sonra olmalı.');
  if (n > MAX_EXACT_NIGHTS) return t('En fazla {n} gece seçebilirsiniz.', { n: MAX_EXACT_NIGHTS });
  return null;
}

const dm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/** "22.01.2027 - 25.01.2027, 3 gece" for the plan page subtitle. */
export function exactDatesText(checkIn: string, checkOut: string, t: TFn = trT): string {
  return t('{from} - {to}, {n} gece', { from: dm(checkIn), to: dm(checkOut), n: nightsBetween(checkIn, checkOut) });
}

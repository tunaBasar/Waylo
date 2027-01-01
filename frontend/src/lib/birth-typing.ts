/**
 * i3 (01.01.2027): a birth date is typed, not hunted in a year list. "01051990" or "1.5.1990" both become
 * "01.05.1990"; only a real day with a four digit year from 1900 counts. Twin of mobile/src/features/birthTyping.ts,
 * keep both identical below this comment.
 */

/** Dots while typing: digits only get a dot after the day and after the month ("0105" -> "01.05"). */
export function dotBirthText(raw: string): string {
  if (/^\d{4}[.\/-]/.test(raw.trim())) return raw.trim().replace(/[^\d.\/-]/g, '').slice(0, 10); // year first, kept as typed
  if (/[.\/-]/.test(raw)) return raw.replace(/[\/-]/g, '.').replace(/[^\d.]/g, '').slice(0, 10);
  const d = raw.replace(/\D/g, '').slice(0, 8);
  return d.length <= 2 ? d : d.length <= 4 ? `${d.slice(0, 2)}.${d.slice(2)}` : `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4)}`;
}

/**
 * "GG.AA.YYYY" -> ISO, null while incomplete or not a real day, year 1900 or later. Year first ("1985-03-12",
 * "1985.03.12") is clear too and accepted; nothing else is guessed.
 */
export function birthTextToIso(text: string): string | null {
  const v = text.trim();
  const ymd = /^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/.exec(v);
  const m = ymd ? [v, ymd[3], ymd[2], ymd[1]] : /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1900 || mo < 1 || mo > 12 || d < 1) return null;
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCMonth() !== mo - 1) return null;
  return `${String(y)}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** ISO -> "GG.AA.YYYY" ('' when empty). */
export function isoToBirthText(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
}

/** Year an empty birth date picker opens on: about 40 years back (an adult), e.g. 1987 in 2027. */
export const BIRTH_OPEN_YEARS_BACK = 40;

/** Text under a left birth date field: null while empty or fine. */
export const BIRTH_TYPED_ERROR_TEXT = 'Doğum tarihini gg.aa.yyyy olarak yazın, örneğin 12.03.1985.';
export const birthTypedError = (text: string): string | null => (text.trim() && !birthTextToIso(text) ? BIRTH_TYPED_ERROR_TEXT : null);

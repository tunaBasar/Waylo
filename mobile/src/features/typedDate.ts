/**
 * Web build of the app: a date input reports every keystroke, so a year being typed ("1", "19", "198") arrived as a date
 * (new Date(1, ...) is 1901) and OptionalDateField swapped the field under the cursor. A typed value counts only with a
 * complete year (1900 or later) and a real day. Pure, unit tested.
 */
export function typedDate(text: string | null | undefined): { y: number; m: number; d: number; hh: number; mm: number } | null {
  const match = /^(\d{4,})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec((text ?? '').trim());
  if (!match) return null;
  const [y, m, d, hh, mm] = [1, 2, 3, 4, 5].map((i) => Number(match[i] ?? 0));
  if (y < 1900 || y > 9999 || m < 1 || m > 12 || d < 1 || hh > 23 || mm > 59) return null;
  const probe = new Date(2000, m - 1, d);
  probe.setFullYear(y);
  if (probe.getMonth() !== m - 1 || probe.getDate() !== d) return null; // 31 February and the like
  return { y, m, d, hh, mm };
}

/** The local Date of a complete typed value, else null (setFullYear keeps years below 100 out of the 19xx trap). */
export function typedLocalDate(text: string | null | undefined): Date | null {
  const p = typedDate(text);
  if (!p) return null;
  const out = new Date(2000, p.m - 1, p.d, p.hh, p.mm);
  out.setFullYear(p.y);
  return out;
}

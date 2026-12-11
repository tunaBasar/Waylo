/** Initials for the account avatar ("deniz yılmaz" -> "DY"), Turkish upper case; "?" when both names are empty. */
export function initials(first: string | null | undefined, last: string | null | undefined): string {
  const a = (first ?? '').trim().charAt(0);
  const b = (last ?? '').trim().charAt(0);
  return `${a}${b}`.toLocaleUpperCase('tr-TR') || '?';
}

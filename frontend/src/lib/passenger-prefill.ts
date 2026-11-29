export interface PrefillUser { firstName?: string | null; lastName?: string | null }

/** Name of the signed-in customer for passenger 1, or null (guest, session still loading, no name). */
export function passengerPrefill(user: PrefillUser | null | undefined, loading: boolean): { firstName: string; lastName: string } | null {
  if (loading || !user) return null;
  const firstName = (user.firstName ?? '').trim();
  const lastName = (user.lastName ?? '').trim();
  if (!firstName && !lastName) return null;
  return { firstName, lastName };
}

/** Keeps what the customer typed: the prefill only fills a field that is still empty. */
export function fillIfEmpty(current: string, prefill: string): string {
  return current.trim() === '' ? prefill : current;
}

/** Value to show: the prefill while the field was never edited (edited === null), otherwise exactly what was typed (an edited empty field stays empty). */
export function shownValue(edited: string | null, prefill: string): string {
  return edited === null ? prefill : edited;
}

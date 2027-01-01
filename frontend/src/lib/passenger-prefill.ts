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

/**
 * i2-aile-3: the further guests typed once on the hotel page of the same plan (cart HOTEL items, special.guestNames),
 * offered to the flight, bus and tour passenger forms after the account holder. Names only, never identity numbers;
 * read from the cart the customer already has, nothing new is stored. The account holder's own name is skipped.
 */
export function planGuestNames(items: readonly { vertical: string; special?: { guestNames?: string[][] | null } | null }[] | null | undefined,
  account?: PrefillUser | null): { firstName: string; lastName: string }[] {
  const own = `${(account?.firstName ?? '').trim()} ${(account?.lastName ?? '').trim()}`.trim().toLocaleLowerCase('tr-TR');
  const seen = new Set<string>();
  const out: { firstName: string; lastName: string }[] = [];
  for (const i of items ?? []) {
    if (i.vertical !== 'HOTEL') continue;
    for (const name of (i.special?.guestNames ?? []).flat()) {
      const n = (name ?? '').trim().replace(/\s+/g, ' ');
      const key = n.toLocaleLowerCase('tr-TR');
      if (!n || key === own || seen.has(key)) continue;
      seen.add(key);
      const cut = n.lastIndexOf(' ');
      out.push(cut > 0 ? { firstName: n.slice(0, cut), lastName: n.slice(cut + 1) } : { firstName: n, lastName: '' });
    }
  }
  return out;
}

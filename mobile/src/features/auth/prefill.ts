interface NameSource { firstName?: string | null; lastName?: string | null }

/** Passenger 1 name parts from the signed-in profile (names only, never identity fields). Guests get empty strings. */
export function passengerPrefill(user: NameSource | null | undefined): { first: string; last: string; full: string } {
  const first = (user?.firstName ?? '').trim();
  const last = (user?.lastName ?? '').trim();
  return { first, last, full: [first, last].filter(Boolean).join(' ') };
}

/** What a name field shows: the customer's own text once they typed (even if emptied), else the prefill. */
export const fieldValue = (typed: string | null, prefill: string) => typed ?? prefill;

/**
 * i2-aile-3 (twin of web lib/passenger-prefill planGuestNames): the further guests typed once on the hotel page of the
 * same plan (cart HOTEL items, special.guestNames) for the flight and bus forms after the account holder. Names only,
 * never identity numbers; read from the cart, nothing new stored. The account holder's own name is skipped.
 */
export function planGuestNames(items: readonly { vertical: string; special?: { guestNames?: string[][] | null } | null }[] | null | undefined,
  account?: NameSource | null): { firstName: string; lastName: string }[] {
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

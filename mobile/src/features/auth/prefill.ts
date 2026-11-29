interface NameSource { firstName?: string | null; lastName?: string | null }

/** Passenger 1 name parts from the signed-in profile (names only, never identity fields). Guests get empty strings. */
export function passengerPrefill(user: NameSource | null | undefined): { first: string; last: string; full: string } {
  const first = (user?.firstName ?? '').trim();
  const last = (user?.lastName ?? '').trim();
  return { first, last, full: [first, last].filter(Boolean).join(' ') };
}

/** What a name field shows: the customer's own text once they typed (even if emptied), else the prefill. */
export const fieldValue = (typed: string | null, prefill: string) => typed ?? prefill;

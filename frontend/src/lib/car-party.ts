/**
 * y4 (01.01.2027): a party of nine could add a seven-seat car without a word. The car card and the add step say
 * "7 koltuk, 9 kişisiniz" (children and babies count) and offer as many cars as the party needs (at most 3). The party
 * comes from the trip context (the last hotel, flight or bus search). Twin of mobile/src/features/cars/party.ts, keep
 * both identical below this comment.
 */
type T = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: T = (s, v) => s.replace(/\{(\w+)\}/g, (a, k: string) => (v && k in v ? String(v[k]) : a));

export const MAX_CARS_AT_ONCE = 3;

/** People of the trip: adults plus children plus babies, null when the trip does not say. */
export function partySize(ctx: { adults?: number | null; childAges?: number[] | null; infantAges?: number[] | null } | null | undefined): number | null {
  if (!ctx?.adults) return null;
  return ctx.adults + (ctx.childAges?.length ?? 0) + (ctx.infantAges?.length ?? 0);
}

/** How many cars of this size the party needs (1 when it fits or the party is unknown). */
export const carsNeeded = (seats: number, people: number | null): number =>
  !people || seats <= 0 || people <= seats ? 1 : Math.ceil(people / seats);

/** "7 koltuk, 9 kişisiniz. Bu araca sığmazsınız, 2 araç gerekir." or null when the party fits or is unknown. */
export function seatPartyText(seats: number, people: number | null, t: T = fill): string | null {
  const n = carsNeeded(seats, people);
  if (n <= 1 || !people) return null;
  const base = t('{seats} koltuk, {people} kişisiniz (çocuklar ve bebekler dahil).', { seats, people });
  return n <= MAX_CARS_AT_ONCE
    ? `${base} ${t('Bu araca sığmazsınız, {count} araç gerekir.', { count: n })}`
    : `${base} ${t('Bu araca sığmazsınız. Daha büyük bir araç seçin.')}`;
}

/** Button text: "2 araç sepete ekle". */
export const addCarsText = (n: number, t: T = fill): string => t('{count} araç sepete ekle', { count: n });

/** z8 (hog 01.01.2027): why a driver under 18 cannot rent, and what he can do instead; shown on the form, not as a toast. */
export const UNDER_18_DRIVER_TEXT = 'Araç kiralamada sürücünün en az 18 yaşında olması ve geçerli ehliyeti olması gerekir. Kiralamayı ehliyetli bir yetişkin yapmalıdır. 18 yaşından küçükseniz otobüs ve uçak biletini veli bilgileriyle alabilirsiniz.';

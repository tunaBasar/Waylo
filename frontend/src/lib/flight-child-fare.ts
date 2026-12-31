/**
 * FLIGHT-CHILDREN-CONTRACT 8 (D124): on Waylo's own (INTERNAL) flights a child pays the server's `childFare`, a lap
 * infant flies free; DUFFEL offers carry no childFare and stay the airline's price. The client never computes the
 * percentage, it only adds up what the server sent. Pure, unit tested; twin of mobile/src/features/flights/childFare.ts.
 * No imports on purpose (node tests load it as is); the inline default keeps the Turkish output.
 */

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** Shown in a party picker once a child or an infant is chosen. */
export const CHILD_FARE_HINT = "Waylo'nun kendi uçuşlarında 2-17 yaş çocuklar %25 indirimli, kucaktaki bebek ücretsizdir. Diğer havayollarında fiyatı havayolu belirler.";

export const showChildFareHint = (children: number, infants: number): boolean => children + infants > 0;

/** The counts of a search party: { adults, children, infants }. */
export const partyCounts = (p: { adults: number; childAges: unknown[]; infantAges: unknown[] }): { adults: number; children: number; infants: number } =>
  ({ adults: p.adults, children: p.childAges.length, infants: p.infantAges.length });

export interface ChildPriced {
  totalAmount: number;
  currency: string;
  adults?: number;
  groupTotal?: number;
  children?: number;
  infants?: number;
  childFare?: number | null;
}

const kurus = (v: number): number => Math.round(v * 100);
const feeFor = (currency: string, feePerPax: number): number => (currency === 'TRY' && feePerPax > 0 ? feePerPax : 0);

/**
 * Fare of a party without the service fee: the offer's groupTotal when it was priced for exactly this party, else
 * adults x totalAmount + children x childFare (the adult fare when the offer has no childFare). Infants pay nothing.
 */
export function partyFareTotal(o: ChildPriced, adults: number, children = 0, infants = 0): number {
  const priced = typeof o.groupTotal === 'number' && (o.adults ?? 0) === adults && (o.children ?? 0) === children && (o.infants ?? 0) === infants;
  if (priced) return o.groupTotal as number;
  const child = typeof o.childFare === 'number' ? o.childFare : o.totalAmount;
  return (kurus(o.totalAmount) * adults + kurus(child) * children) / 100;
}

/**
 * Lines under the total of a mixed party (the party line above already says "hizmet bedeli dahil"):
 * "2 yetişkin: kişi başı ₺1.748,90", "1 çocuk: ₺1.324,15", "1 bebek: kucakta ücretsiz". The per-person prices carry the
 * per-seat service fee, so the lines add up to `shownTotal`. Null for an offer without childFare, a party of adults
 * only, or parts that would not add up to `shownTotal` to the kuruş.
 */
export function fareBreakdownLines(o: ChildPriced, party: { adults: number; children: number; infants: number }, feePerPax: number,
  shownTotal: number, fmt: (v: number) => string, t: TFn = trT): string[] | null {
  if (typeof o.childFare !== 'number' || party.children + party.infants === 0) return null;
  const fee = kurus(feeFor(o.currency, feePerPax));
  const adultK = kurus(o.totalAmount) + fee;
  const childK = kurus(o.childFare) + fee;
  if (party.adults * adultK + party.children * childK !== kurus(shownTotal)) return null;
  const line = (who: string, n: number, k: number) => (n > 1
    ? t('{who}: kişi başı {amount}', { who, amount: fmt(k / 100) })
    : t('{who}: {amount}', { who, amount: fmt(k / 100) }));
  return [
    line(t('{count} yetişkin', { count: party.adults }), party.adults, adultK),
    party.children > 0 ? line(t('{count} çocuk', { count: party.children }), party.children, childK) : null,
    party.infants > 0 ? t('{who}: kucakta ücretsiz', { who: t('{count} bebek', { count: party.infants }) }) : null,
  ].filter((x): x is string => !!x);
}

/**
 * Children and infants of the web trip planner (FLIGHT-CHILDREN-CONTRACT 1 and 5). Web copy of
 * mobile/src/features/plan/planParty.ts. Pure, unit tested; imports only import-free modules.
 */
import { partyFareTotal } from './flight-child-fare';
import { partyText } from './flight-party';
import { tripFlightAges } from './trip-context';

// Import-free t() default so node tests load the file as is (I18N-GLOSSARY: `t: TFn = trT` last).
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export const PLAN_ADULT_LABEL = 'Yetişkin';
export const PLAN_CHILD_LABEL = 'Çocuk (2-17 yaş)';
export const PLAN_INFANT_LABEL = 'Bebek (0-2 yaş, kucakta)';
export const childAgeLabel = (i: number, t: TFn = trT): string => t('{number}. çocuğun yaşı', { number: i + 1 });
export const infantAgeLabel = (i: number, t: TFn = trT): string => t('{number}. bebeğin yaşı', { number: i + 1 });
/** New children start at 2 and infants at 0; the traveller sets the real age. */
export const NEW_CHILD_AGE = 2;
export const NEW_INFANT_AGE = 0;
export const PLAN_MAX_CHILDREN = 8;
export const CHILD_AGES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
export const INFANT_AGES = [0, 1];

export interface PlanAges { childAges?: number[]; infantAges?: number[] }

/** Resizes an age list, new entries get `fill`. */
export function resizeAges(list: number[], n: number, fill: number): number[] {
  return Array.from({ length: Math.max(0, n) }, (_, i) => (i < list.length ? list[i] : fill));
}

/** Stepper bounds of the plan form: children 0..min(8, 9 - adults) (flight seats), infants 0..adults. */
export function planPartyLimits(adults: number): { children: number; infants: number } {
  return { children: Math.max(0, Math.min(PLAN_MAX_CHILDREN, 9 - adults)), infants: Math.max(0, adults) };
}

/** Stored ages back to valid lists (children 2-17, infants 0-1, within the limits of `adults`); empty lists are left out. */
export function parseAges(o: { childAges?: unknown; infantAges?: unknown } | null | undefined, adults: number): PlanAges {
  const lim = planPartyLimits(adults);
  const ints = (v: unknown, lo: number, hi: number) => (Array.isArray(v) ? v.filter((a): a is number => Number.isInteger(a) && a >= lo && a <= hi) : []);
  const c = ints(o?.childAges, 2, 17).slice(0, lim.children);
  const i = ints(o?.infantAges, 0, 1).slice(0, lim.infants);
  return { ...(c.length ? { childAges: c } : {}), ...(i.length ? { infantAges: i } : {}) };
}

/**
 * Ages a flight leg carries: the plan's own children and infants when the plan has any, else the trip context's.
 * Both go through the same contract filter (children 2-17 with adults + children <= 9, infants 0-1 at most one per adult).
 */
export function planLegAges(plan: PlanAges | null | undefined, trip: PlanAges | null | undefined, legAdults: number): PlanAges {
  const own = !!plan && ((plan.childAges?.length ?? 0) + (plan.infantAges?.length ?? 0) > 0);
  return tripFlightAges(own ? plan : trip, legAdults);
}

/** Seated passengers of a leg: adults and children (an infant sits on a lap). */
export const legSeated = (q: { adults: number; childAges?: number[] }): number => q.adults + (q.childAges?.length ?? 0);

const moneyText = (v: number, currency: string, locale = 'tr-TR') => new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(v);

/**
 * Leg total of an offer: one-type parties "N yolcu: X" (null for one passenger); a party with children or infants
 * shows the group total for everyone, "2 yetişkin, 1 çocuk, 1 bebek: X". The group total is the offer's own when it was
 * priced for the whole party, else adults x the per-seat price + children x the child fare (FLIGHT-CHILDREN-CONTRACT 8).
 * `feePerPax` (TRY service fee per seated passenger, infants pay none) is added and named, so the number is the one of
 * the offer page and the cart to the kuruş.
 */
export function legTotalsText(o: { totalAmount: number; currency: string; adults?: number; groupTotal?: number; children?: number; infants?: number; childFare?: number | null },
  q: { adults: number; childAges?: number[]; infantAges?: number[] }, t: TFn = trT, locale = 'tr-TR', feePerPax = 0): string | null {
  const children = q.childAges?.length ?? 0;
  const infants = q.infantAges?.length ?? 0;
  const fee = o.currency === 'TRY' && feePerPax > 0 ? feePerPax : 0;
  const total = (Math.round(partyFareTotal(o, q.adults, children, infants) * 100) + Math.round(fee * 100) * (q.adults + children)) / 100;
  const text = children + infants === 0
    ? (q.adults > 1 ? t('{count} yolcu: {amount}', { count: q.adults, amount: moneyText(total, o.currency, locale) }) : null)
    : t('{party}: {amount}', { party: partyText({ adults: q.adults, children, infants }, t), amount: moneyText(total, o.currency, locale) });
  return text && fee > 0 ? t('{text} (hizmet bedeli dahil)', { text }) : text;
}

/** Subtitle part of the plan party: "2 yetişkin, 1 çocuk". */
export const planPartyText = (adults: number, ages: PlanAges | null | undefined, t: TFn = trT): string =>
  partyText({ adults, children: ages?.childAges?.length ?? 0, infants: ages?.infantAges?.length ?? 0 }, t);

/** The ages of a plan, for copying into a new plan of the same trip. */
export const agesOf = (p: PlanAges | null | undefined): PlanAges => ({
  ...(p?.childAges?.length ? { childAges: [...p.childAges] } : {}),
  ...(p?.infantAges?.length ? { infantAges: [...p.infantAges] } : {}),
});

/**
 * Persona y9: the party of a hotel offer travels with the plan to flights and bus. Hotel children ages 0..17 split into
 * seated children (2-17) and lap infants (0-1); both lists are always set, so an offer without children clears old ones.
 */
export function quotePartyAges(childrenAges: readonly number[] | null | undefined): { childAges: number[]; infantAges: number[] } {
  const ages = (childrenAges ?? []).filter((a) => Number.isInteger(a) && a >= 0 && a <= 17);
  return { childAges: ages.filter((a) => a >= 2), infantAges: ages.filter((a) => a < 2) };
}

/** Persona y9: the party the offer's total is for, "2 yetişkin, 1 çocuk için" (children 2-17, lap infants 0-1). */
export function quotePartyLine(adults: number, childrenAges: readonly number[] | null | undefined, t: TFn = trT): string {
  const a = quotePartyAges(childrenAges);
  return t('{party} için', { party: partyText({ adults, children: a.childAges.length, infants: a.infantAges.length }, t) });
}

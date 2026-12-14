/** D115 leftovers in the planner (FLIGHT-CHILDREN-CONTRACT 1 and 5): the plan's children and infants. Pure, unit tested. */
import { money } from '@/features/format';
import { offerGroupTotal, totalsText } from '@/features/flights/passengers';
import { partyText } from '@/features/flights/party';
import { tripFlightAges } from '@/features/trip/trip';

export const PLAN_CHILD_LABEL = 'Çocuk (2-11 yaş)';
export const PLAN_INFANT_LABEL = 'Bebek (0-2 yaş, kucakta)';
export const childAgeLabel = (i: number): string => `${i + 1}. çocuğun yaşı`;
export const infantAgeLabel = (i: number): string => `${i + 1}. bebeğin yaşı`;
/** New children start at 2 and infants at 0; the traveller sets the real age with the stepper. */
export const NEW_CHILD_AGE = 2;
export const NEW_INFANT_AGE = 0;
export const PLAN_MAX_CHILDREN = 8;

export interface PlanAges { childAges?: number[]; infantAges?: number[] }

/** Resizes an age list, new entries get `fill`. */
export function resizeAges(list: number[], n: number, fill: number): number[] {
  return Array.from({ length: Math.max(0, n) }, (_, i) => (i < list.length ? list[i] : fill));
}

/** Stepper bounds of the plan form: children 0..min(8, 9 - adults) (flight seats), infants 0..adults. */
export function planPartyLimits(adults: number): { children: number; infants: number } {
  return { children: Math.max(0, Math.min(PLAN_MAX_CHILDREN, 9 - adults)), infants: Math.max(0, adults) };
}

/**
 * Ages a flight leg carries: the plan's own children and infants when the plan has any, else the trip context's.
 * Both go through the same contract filter (children 2-11 with adults + children <= 9, infants 0-1 at most one per adult).
 */
export function planLegAges(plan: PlanAges | null | undefined, trip: PlanAges | null | undefined, legAdults: number): PlanAges {
  const own = plan && ((plan.childAges?.length ?? 0) + (plan.infantAges?.length ?? 0) > 0);
  return tripFlightAges(own ? plan : trip, legAdults);
}

/** Seated passengers of a leg: adults and children (an infant sits on a lap). */
export const legSeated = (q: { adults: number; childAges?: number[] }): number => q.adults + (q.childAges?.length ?? 0);

/**
 * Leg total under a flight card: one-type parties keep "N yolcu: X" (null for one passenger); a party with children or
 * infants shows the group total for everyone, "2 yetişkin, 1 çocuk, 1 bebek: X".
 */
export function legTotalsText(o: { totalAmount: number; currency: string; adults?: number; groupTotal?: number },
  q: { adults: number; childAges?: number[]; infantAges?: number[] }): string | null {
  const children = q.childAges?.length ?? 0;
  const infants = q.infantAges?.length ?? 0;
  if (children + infants === 0) return totalsText(o, q.adults);
  return `${partyText({ adults: q.adults, children, infants })}: ${money(offerGroupTotal(o, legSeated(q)), o.currency)}`;
}

/** Subtitle part of the plan party: "2 yetişkin, 1 çocuk". */
export const planPartyText = (adults: number, ages: PlanAges): string =>
  partyText({ adults, children: ages.childAges?.length ?? 0, infants: ages.infantAges?.length ?? 0 });

/**
 * Children of the hotel step (availability, calendar and quote take `childrenAges`): the plan's children and infants
 * together, valid ages 0..11 only, at most 10 (the quote limit). Empty for an adult-only plan.
 */
export function planHotelChildAges(plan: PlanAges | null | undefined): number[] {
  const all = [...(plan?.childAges ?? []), ...(plan?.infantAges ?? [])];
  return all.filter((a) => Number.isInteger(a) && a >= 0 && a <= 11).slice(0, 10);
}

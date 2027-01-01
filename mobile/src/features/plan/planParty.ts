/** D115 leftovers in the planner (FLIGHT-CHILDREN-CONTRACT 1 and 5): the plan's children and infants. Pure, unit tested. */

import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;
import { money } from '@/features/format';
import { partyFareTotal } from '@/features/flights/childFare';
import { FEE_INCLUDED_TEXT, totalsText } from '@/features/flights/passengers';
import { partyText } from '@/features/flights/party';
import { tripFlightAges } from '@/features/trip/trip';
import { effectiveRooms, parseRoomsParam, roomsForParty } from '@/features/hotels/roomsParty';

export const PLAN_CHILD_LABEL = t('Çocuk (2-17 yaş)');
export const PLAN_INFANT_LABEL = t('Bebek (0-2 yaş, kucakta)');
export const childAgeLabel = (i: number, t: TFn = trT): string => t('{number}. çocuğun yaşı', { number: i + 1 });
export const infantAgeLabel = (i: number, t: TFn = trT): string => t('{number}. bebeğin yaşı', { number: i + 1 });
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
 * Both go through the same contract filter (children 2-17 with adults + children <= 9, infants 0-1 at most one per adult).
 */
export function planLegAges(plan: PlanAges | null | undefined, trip: PlanAges | null | undefined, legAdults: number): PlanAges {
  const own = plan && ((plan.childAges?.length ?? 0) + (plan.infantAges?.length ?? 0) > 0);
  return tripFlightAges(own ? plan : trip, legAdults);
}

/** Seated passengers of a leg: adults and children (an infant sits on a lap). */
export const legSeated = (q: { adults: number; childAges?: number[] }): number => q.adults + (q.childAges?.length ?? 0);

/**
 * Leg total under a flight card: one-type parties keep "N yolcu: X" (null for one passenger); a party with children or
 * infants shows the group total for everyone, "2 yetişkin, 1 çocuk, 1 bebek: X". `feePerPax` (TRY service fee per seated
 * passenger, infants pay none) is added and named, so the number is the one of the offer page and the cart to the kuruş.
 */
export function legTotalsText(o: { totalAmount: number; currency: string; adults?: number; groupTotal?: number; children?: number; infants?: number; childFare?: number | null },
  q: { adults: number; childAges?: number[]; infantAges?: number[] }, t: TFn = trT, feePerPax = 0): string | null {
  const children = q.childAges?.length ?? 0;
  const infants = q.infantAges?.length ?? 0;
  if (children + infants === 0) return totalsText(o, q.adults, feePerPax, t);
  const fee = o.currency === 'TRY' && feePerPax > 0 ? feePerPax : 0;
  const total = (Math.round(partyFareTotal(o, q.adults, children, infants) * 100) + Math.round(fee * 100) * (q.adults + children)) / 100;
  const text = `${partyText({ adults: q.adults, children, infants }, t)}: ${money(total, o.currency)}`;
  return fee > 0 ? `${text} (${t(FEE_INCLUDED_TEXT)})` : text;
}

/** Children and infants together: everybody who is not an adult (rooms are counted by people). */
export const planPeople = (ages: PlanAges | null | undefined): number => (ages?.childAges?.length ?? 0) + (ages?.infantAges?.length ?? 0);

/** Rooms of the plan (13.5): the changed value or the default of the party; `fallback` is the address's own value. */
export function planRooms(plan: (PlanAges & { adults: number; rooms?: number }) | null | undefined, fallback: { adults: number; rooms?: number | null; ages?: PlanAges }): number {
  if (plan) return effectiveRooms(plan.rooms, plan.adults, planPeople(plan));
  return effectiveRooms(fallback.rooms, fallback.adults, planPeople(fallback.ages));
}

/** The rooms an address carries (`rooms` param), null when it has none. */
export const hotelRoomsParam = (v: string | string[] | undefined): number | null => parseRoomsParam(v);

/** Subtitle part of the plan party: "2 yetişkin, 1 çocuk". */
export const planPartyText = (adults: number, ages: PlanAges, t: TFn = trT): string =>
  partyText({ adults, children: ages.childAges?.length ?? 0, infants: ages.infantAges?.length ?? 0 }, t);

/**
 * Children of the hotel step (availability, calendar and quote take `childrenAges`): the plan's children and infants
 * together, valid ages 0..17 only, at most 10 (the quote limit). Empty for an adult-only plan.
 */
export function planHotelChildAges(plan: PlanAges | null | undefined): number[] {
  const all = [...(plan?.childAges ?? []), ...(plan?.infantAges ?? [])];
  return all.filter((a) => Number.isInteger(a) && a >= 0 && a <= 17).slice(0, 10);
}

const agesParam = (v: string | string[] | undefined, min: number, max: number): number[] =>
  (Array.isArray(v) ? v.join(',') : v ?? '').split(',').filter((x) => x.trim() !== '').map(Number)
    .filter((a) => Number.isInteger(a) && a >= min && a <= max).slice(0, PLAN_MAX_CHILDREN);

/**
 * PERSONA-FIXES 8.2: query of a planner hotel address (login return, favourite): the whole party, children and
 * infants as comma lists next to adults and the dates.
 */
export function planHotelQuery(adults: number, ages: PlanAges, dates: { checkIn?: string | null; checkOut?: string | null } = {}, rooms?: number | null): string {
  const q: Record<string, string> = { adults: String(adults) };
  // PERSONA-FIXES 13.5: the rooms ride along only when they differ from the default of the party
  if (rooms != null && rooms !== roomsForParty(adults, planPeople(ages))) q.rooms = String(rooms);
  if (ages.childAges?.length) q.childAges = ages.childAges.join(',');
  if (ages.infantAges?.length) q.infantAges = ages.infantAges.join(',');
  if (dates.checkIn) q.checkIn = dates.checkIn;
  if (dates.checkOut) q.checkOut = dates.checkOut;
  return new URLSearchParams(q).toString();
}

/** The party of the hotel screen: the plan's when it has one, else the address's own (8.2). */
export function hotelPartyAges(plan: PlanAges | null | undefined, params: { childAges?: string | string[]; infantAges?: string | string[] }): PlanAges {
  if (plan) return { childAges: plan.childAges ?? [], infantAges: plan.infantAges ?? [] };
  return { childAges: agesParam(params.childAges, 2, 17), infantAges: agesParam(params.infantAges, 0, 1) };
}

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

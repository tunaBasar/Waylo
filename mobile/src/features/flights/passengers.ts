import type { CartTrip } from '@/api';
import { identityError, identityPayload, type IdentityInput } from '@/features/bus/identity';
import { money } from '@/features/format';
import { DUFFEL_ERROR_MESSAGES } from './duffel';
import { PARTY_ERROR_MESSAGES } from './party';

/** Several passengers per flight booking (FLIGHT-SUPPLIER-CONTRACT.md section 10). Pure helpers, unit tested. */
export const MIN_FLIGHT_PASSENGERS = 1;
export const MAX_FLIGHT_PASSENGERS = 9;

/** Whole number from 1 to 9 for any input (route param, number, junk). Junk and missing mean 1. */
export function clampAdults(value: unknown): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\s*\d{1,6}\s*$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return MIN_FLIGHT_PASSENGERS;
  return Math.min(MAX_FLIGHT_PASSENGERS, Math.max(MIN_FLIGHT_PASSENGERS, Math.trunc(n)));
}

/** Passengers a planner flight leg is searched for: the plan adults, at most 9. */
export const planFlightAdults = (planAdults: number): number => clampAdults(planAdults);

export const PLAN_FLIGHT_LIMIT_TEXT = 'Uçak ayağı en fazla 9 yolcu için aranır.';
/** The limit note is shown only when the plan has more adults than a flight can carry. */
export const planFlightLimitNote = (planAdults: number): string | null => (planAdults > MAX_FLIGHT_PASSENGERS ? PLAN_FLIGHT_LIMIT_TEXT : null);

export const passengerCountText = (n: number): string => `${n} yolcu`;

interface Priced { totalAmount: number; currency: string; adults?: number; groupTotal?: number }

/** Group total of an offer: the server's groupTotal, else the per-passenger price times the passengers. */
export function offerGroupTotal(o: Priced, adults: number): number {
  if (typeof o.groupTotal === 'number') return o.groupTotal;
  return Math.round(o.totalAmount * adults * 100) / 100;
}

/** "2 yolcu: 3.300,00 TL" for 2 or more passengers, null for one (the per-passenger price is the whole price). */
export function totalsText(o: Priced, adults: number): string | null {
  if (adults <= 1) return null;
  return `${passengerCountText(adults)}: ${money(offerGroupTotal(o, adults), o.currency)}`;
}

/** Cart label: "WD5335 IST → AYT" for one passenger, "WD5335 IST → AYT, 2 yolcu" for a group. */
export function flightCartLabel(o: { flightNumber: string; departureAirport: string; arrivalAirport: string }, adults: number): string {
  const base = `${o.flightNumber} ${o.departureAirport} → ${o.arrivalAirport}`;
  return adults > 1 ? `${base}, ${passengerCountText(adults)}` : base;
}

/** Passenger count of a cart trip tag: old trips without it mean 1. */
export const tripPassengers = (t: Pick<CartTrip, 'passengers'> | undefined): number => clampAdults(t?.passengers);

export interface FlightPassengerForm extends IdentityInput { firstName: string; lastName: string }

export const emptyPassenger = (): FlightPassengerForm => ({ firstName: '', lastName: '', identityType: 'TCKN', identityNumber: '', nationality: '' });

/** Typed text per passenger (null = untouched). Passenger 1 shows the account prefill until the customer types. */
export interface PassengerDraft { first: string | null; last: string | null; identity: IdentityInput }
export const emptyDraft = (): PassengerDraft => ({ first: null, last: null, identity: { identityType: 'TCKN', identityNumber: '', nationality: '' } });

/** Drafts resized to `count` (kept entries unchanged). */
export function draftsFor(count: number, cur: PassengerDraft[]): PassengerDraft[] {
  return Array.from({ length: count }, (_, i) => cur[i] ?? emptyDraft());
}

/** Form values of the drafts: passenger 1 falls back to the prefill, the others are empty. */
export function passengerForms(drafts: PassengerDraft[], prefill: { first: string; last: string }): FlightPassengerForm[] {
  return drafts.map((d, i) => ({
    firstName: d.first ?? (i === 0 ? prefill.first : ''),
    lastName: d.last ?? (i === 0 ? prefill.last : ''),
    ...d.identity,
  }));
}

export const DUPLICATE_IDENTITY_TEXT = 'Aynı kimlik numarası birden fazla yolcuda kullanılamaz.';

/** Index of the first passenger repeating an earlier identity; passengers that have not typed a number yet are ignored. -1 when none. */
export function duplicatePassengerIndex(list: IdentityInput[]): number {
  const seen = new Set<string>();
  for (let i = 0; i < list.length; i++) {
    if (list[i].identityNumber.trim() === '') continue;
    const p = identityPayload(list[i]);
    const key = `${p.identityType}:${p.identityNumber}`;
    if (seen.has(key)) return i;
    seen.add(key);
  }
  return -1;
}

/** True when every passenger has a name and a valid identity, and no identity repeats. */
export function passengersValid(list: FlightPassengerForm[]): boolean {
  return list.length > 0 && list.every((p) => p.firstName.trim() !== '' && p.lastName.trim() !== '' && identityError(p) === null) && duplicatePassengerIndex(list) < 0;
}

/** Wire passengers of the package request (POST /api/orders/package, FLIGHT item). */
export function flightPassengersRequest(list: FlightPassengerForm[], seats: string[] = []): Record<string, string>[] {
  return list.map((p, i) => {
    const seat = (seats[i] ?? '').trim();
    return { firstName: p.firstName.trim(), lastName: p.lastName.trim(), ...identityPayload(p), ...(seat !== '' ? { seatNumber: seat } : {}) };
  });
}

/** Server error codes of flight offers and orders in Turkish. */
export const FLIGHT_ERROR_TEXT: Record<string, string> = {
  ...DUFFEL_ERROR_MESSAGES,
  ...PARTY_ERROR_MESSAGES,
  // offer problems (same texts as the web): never the English server message
  OFFER_EXPIRED: 'Teklifin süresi doldu, lütfen yeniden arama yapın.',
  INVALID_OFFER: 'Teklif geçersiz, lütfen yeniden arama yapın.',
  FARE_CHANGED: 'Ücret değişti, lütfen yeniden arama yapın.',
  PASSENGER_COUNT_UNSUPPORTED: 'En fazla 9 yolcu seçilebilir.',
  DUPLICATE_IDENTITY: DUPLICATE_IDENTITY_TEXT,
  DUPLICATE_SEAT: 'Aynı koltuk iki yolcuya seçilemez.',
  NO_SEAT_AVAILABLE: 'Bu kabinde yeterli boş koltuk kalmadı.',
};
export const flightErrorText = (code: string | null | undefined): string | null => (code ? FLIGHT_ERROR_TEXT[code] ?? null : null);

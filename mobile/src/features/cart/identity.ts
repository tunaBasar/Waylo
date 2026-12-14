import type { CartItem } from '@/api';
import { duplicateIdentityIndex, identityError, type IdentityInput, type IdentityType } from '@/features/bus/identity';

/**
 * Identity numbers are personal data (PASSENGER-IDENTITY-CONTRACT): they live in memory only. These pure helpers
 * keep them out of the persisted cart and tell the cart screen which bus and flight items (one passenger, fields on the request) must be re-entered.
 */
type Row = Record<string, unknown>;

/** Key of the passenger list on the request: bus `passengers`, flight groups `flightPassengers` (legacy flight items are flat). */
export function groupKey(item: CartItem): 'passengers' | 'flightPassengers' | null {
  if (item.vertical === 'BUS') return 'passengers';
  if (item.vertical === 'FLIGHT' && Array.isArray(item.request.flightPassengers)) return 'flightPassengers';
  return null;
}

function passengersOf(item: CartItem): Row[] | null {
  const key = groupKey(item);
  if (key) {
    const p = item.request[key];
    return Array.isArray(p) ? p.filter((x): x is Row => !!x && typeof x === 'object') : null;
  }
  if (item.vertical === 'FLIGHT') return [item.request]; // old flat item: one passenger on the request itself
  return null;
}

/** DUFFEL flight items carry the passport number at item level: personal data, never persisted either. */
function dropPassportNumber(item: CartItem): CartItem {
  if (item.vertical !== 'FLIGHT' || !('passportNumber' in item.request)) return item;
  const { passportNumber: _pp, ...rest } = item.request;
  void _pp;
  return { ...item, request: rest };
}

/** Copy of the cart safe to persist: no bus passenger carries identityNumber. Input is not mutated. */
export function stripIdentities(items: CartItem[]): CartItem[] {
  return items.map(dropPassportNumber).map((item) => {
    const list = passengersOf(item);
    if (!list) return item;
    if (item.vertical === 'FLIGHT' && !groupKey(item)) { const { identityNumber: _drop, ...rest } = item.request; return { ...item, request: rest }; }
    const key = groupKey(item) ?? 'passengers';
    const passengers = list.map((p) => { const { identityNumber: _drop, passportNumber: _pp, ...rest } = p; void _pp; return rest; });
    return { ...item, request: { ...item.request, [key]: passengers } };
  });
}

/** True when a BUS item has a passenger without an identity number (restored from storage). */
export function needsIdentity(item: CartItem): boolean {
  if (typeof item.request.offerId === 'string' && item.request.offerId.startsWith('DFL.')) return false; // DUFFEL asks no TCKN
  const list = passengersOf(item);
  if (!list) return false;
  return list.length === 0 || list.some((p) => typeof p.identityNumber !== 'string' || p.identityNumber.trim() === '');
}

/** The passengers of a bus item as identity inputs (empty number when missing). */
export function identityInputs(item: CartItem): IdentityInput[] {
  return (passengersOf(item) ?? []).map((p) => ({
    identityType: p.identityType === 'PASSPORT' ? 'PASSPORT' as IdentityType : 'TCKN' as IdentityType,
    identityNumber: typeof p.identityNumber === 'string' ? p.identityNumber : '',
    nationality: typeof p.nationality === 'string' ? p.nationality : '',
  }));
}

/** Item with the passenger identity fields (by index) replaced; nationality dropped for TCKN. */
export function withIdentities(item: CartItem, inputs: IdentityInput[]): CartItem {
  const list = passengersOf(item);
  if (!list) return item;
  if (item.vertical === 'FLIGHT' && !groupKey(item)) {
    const { identityType: _t, identityNumber: _n, nationality: _c, ...rest } = item.request;
    const inp = inputs[0];
    if (!inp) return { ...item, request: rest };
    return { ...item, request: inp.identityType === 'TCKN'
      ? { ...rest, identityType: 'TCKN', identityNumber: inp.identityNumber }
      : { ...rest, identityType: 'PASSPORT', identityNumber: inp.identityNumber, nationality: inp.nationality } };
  }
  const passengers = list.map((p, i) => {
    const { identityType: _t, identityNumber: _n, nationality: _c, ...rest } = p;
    const inp = inputs[i];
    if (!inp) return rest;
    return inp.identityType === 'TCKN'
      ? { ...rest, identityType: 'TCKN', identityNumber: inp.identityNumber }
      : { ...rest, identityType: 'PASSPORT', identityNumber: inp.identityNumber, nationality: inp.nationality };
  });
  return { ...item, request: { ...item.request, [groupKey(item) ?? 'passengers']: passengers } };
}

/** All bus items valid for checkout: every passenger identity valid and not repeated within the item. */
export function identitiesReady(items: CartItem[]): boolean {
  return items.every((item) => {
    if (item.vertical !== 'BUS' && item.vertical !== 'FLIGHT') return true;
    const inputs = identityInputs(item);
    return inputs.length > 0 && inputs.every((i) => identityError(i) === null) && duplicateIdentityIndex(inputs) < 0;
  });
}

export const IDENTITY_NOTE = 'Güvenliğiniz için kimlik numaraları cihazda saklanmaz. Lütfen yeniden girin.';

/** Marks bus items that lack identity numbers (call after loading from storage). */
export function markPendingIdentities(items: CartItem[]): CartItem[] {
  return items.map((i) => (needsIdentity(i) ? { ...i, identityPending: true } : i));
}

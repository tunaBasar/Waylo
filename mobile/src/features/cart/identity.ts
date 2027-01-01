import type { CartItem } from '@/api';
import { duplicateIdentityIndex, identityError, type IdentityInput, type IdentityType } from '@/features/bus/identity';
import { cartItemView } from '@/features/cart/display';
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/**
 * Identity numbers are personal data (PASSENGER-IDENTITY-CONTRACT): they live in memory only. These pure helpers
 * keep them out of the persisted cart and tell the cart screen which bus and flight items (one passenger, fields on the request) must be re-entered.
 */
type Row = Record<string, unknown>;

/** Key of the passenger list on the request: bus `passengers`, flight groups `flightPassengers` (legacy flight items are flat). */
export function groupKey(item: CartItem): 'passengers' | 'flightPassengers' | 'travellers' | null {
  if (item.vertical === 'BUS') return 'passengers';
  if (item.vertical === 'TOUR') return 'travellers';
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

/** A flight item of a DUFFEL offer (DUFFEL-ADAPTER-CONTRACT 2.3). */
export function isDuffelCartItem(item: CartItem): boolean {
  return item.vertical === 'FLIGHT' && typeof item.request.offerId === 'string' && item.request.offerId.trim().startsWith('DFL.');
}

/**
 * PERSONA-FIXES-CONTRACT 7.2 (twin of web lib/cart.ts): what an item asks for before it can be bought, one rule for the
 * button and the fields. INTERNAL flights and buses: an identity per passenger. DUFFEL: a passport number per passenger
 * only when the offer asked for the passport (passportCountry / passportExpiry stay in storage, the number does not).
 */
export type CartIdentityNeed = 'NONE' | 'IDENTITY' | 'PASSPORT';

export function identityNeed(item: CartItem): CartIdentityNeed {
  if (item.vertical === 'BUS' || item.vertical === 'TOUR') return 'IDENTITY';
  if (item.vertical !== 'FLIGHT') return 'NONE';
  if (!isDuffelCartItem(item)) return 'IDENTITY';
  return duffelPassportRows(item).length > 0 ? 'PASSPORT' : 'NONE';
}

const asksPassport = (r: Row) => typeof r.passportCountry === 'string' || typeof r.passportExpiry === 'string';

/** The rows of a DUFFEL item that carry a passport: the item request for one adult, else every passenger row that has one. */
function duffelPassportRows(item: CartItem): Row[] {
  if (asksPassport(item.request)) return [item.request];
  const list = Array.isArray(item.request.flightPassengers) ? item.request.flightPassengers as unknown[] : [];
  return list.filter((x): x is Row => !!x && typeof x === 'object' && asksPassport(x as Row));
}

const PASSPORT_NUMBER = /^[A-Za-z0-9]{5,20}$/;

/** Passport numbers of a DUFFEL item in passenger order ('' when missing); one per passenger that needs one. */
export function duffelPassportNumbers(item: CartItem): string[] {
  return duffelPassportRows(item).map((r) => (typeof r.passportNumber === 'string' ? r.passportNumber : ''));
}

/** True when every passport number the DUFFEL item needs is there and well formed. */
export function duffelPassportsOk(item: CartItem): boolean {
  return duffelPassportNumbers(item).every((n) => PASSPORT_NUMBER.test(n.trim()));
}

/** DUFFEL item with its passport numbers (by passport row) replaced. */
export function withPassportNumbers(item: CartItem, numbers: string[]): CartItem {
  if (asksPassport(item.request)) return { ...item, request: { ...item.request, passportNumber: numbers[0] ?? '' } };
  if (!Array.isArray(item.request.flightPassengers)) return item;
  let k = 0;
  const flightPassengers = (item.request.flightPassengers as unknown[]).map((x) => {
    if (!x || typeof x !== 'object' || !asksPassport(x as Row)) return x;
    return { ...(x as Row), passportNumber: numbers[k++] ?? '' };
  });
  return { ...item, request: { ...item.request, flightPassengers } };
}

/** True when the item misses what identityNeed asks for (an identity or passport number of a passenger). */
export function needsIdentity(item: CartItem): boolean {
  const need = identityNeed(item);
  if (need === 'NONE') return false;
  if (need === 'PASSPORT') return duffelPassportNumbers(item).some((n) => n.trim() === '');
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

/** One item ready for checkout: what identityNeed asks for is there and valid (identities not repeated within the item). */
export function itemIdentitiesOk(item: CartItem): boolean {
  const need = identityNeed(item);
  if (need === 'NONE') return true;
  if (need === 'PASSPORT') return duffelPassportsOk(item);
  const inputs = identityInputs(item);
  return inputs.length > 0 && inputs.every((i) => identityError(i) === null) && duplicateIdentityIndex(inputs) < 0;
}

/** All items valid for checkout (itemIdentitiesOk). */
export function identitiesReady(items: CartItem[]): boolean {
  return items.every(itemIdentitiesOk);
}

export const IDENTITY_NOTE = 'Güvenliğiniz için kimlik numaraları cihazda saklanmaz. Lütfen yeniden girin.';

/** Why the order button is disabled for identities: the first item that misses one and where to enter it; null when ready. */
export function identityReason(items: CartItem[], t: TFn = trT): string | null {
  const k = items.findIndex((i) => !itemIdentitiesOk(i));
  if (k < 0) return null;
  const text = identityNeed(items[k]) === 'PASSPORT'
    ? '{item}: yolcuların pasaport numarasını ürünün altındaki alanlara girin. {note}'
    : '{item}: yolcuların kimlik bilgilerini ürünün altındaki alanlara girin. {note}';
  return t(text, { item: t('{number}. kalem ({label})', { number: k + 1, label: cartItemView(items[k], t).title || items[k].label }), note: t(IDENTITY_NOTE) });
}

/** Marks bus items that lack identity numbers (call after loading from storage). */
export function markPendingIdentities(items: CartItem[]): CartItem[] {
  return items.map((i) => (needsIdentity(i) ? { ...i, identityPending: true } : i));
}

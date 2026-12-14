/**
 * Client-side cart ("Sepet"). Items are the request fields of POST /api/orders/package (PACKAGE-ORDER-CONTRACT.md).
 * Prices shown are the offer prices the customer saw, the server re-prices from the holds at checkout.
 * Pure helpers on top, storage wrappers at the bottom so tests can import the pure part.
 */
export type CartVertical = 'HOTEL' | 'CAR' | 'FLIGHT' | 'BUS';

export interface CartItem {
  /** local id, not sent to the server */
  id: string;
  vertical: CartVertical;
  label: string;
  amount: number | null;
  currency: string | null;
  /** ISO time after which the offer/quote is no longer valid, when known */
  expiresAt?: string | null;
  /** bus item restored from storage without identity numbers: the cart asks for them again (memory only) */
  identityPending?: boolean;
  /** flight items: display-only trip identity for the planner ("Sepette"), never part of `request`, never sent */
  trip?: { flightNumber: string; departureDate: string; cabin?: string; /** passenger count, missing in old items = 1 */ passengers?: number };
  /** flight and bus items: leg times (Istanbul local 'YYYY-MM-DDTHH:mm') and ends for the trip plan; display only, never sent, missing in old items */
  when?: { departAt: string; arriveAt?: string | null; from: string; to: string };
  /** flight items: Duffel seats chosen with their prices (SEAT-MAP-CONTRACT 6.4, display only; the request carries `seats`, the hold total is the truth) */
  seats?: { segmentIndex: number; designator: string; price: number; passengerIndex?: number }[];
  /** flight items: Duffel extra bags with their prices (DUFFEL-PASSENGERS-BAGS-CONTRACT 4, display only; the request carries `bags: [{id, quantity}]`) */
  bags?: { id: string; passengerIndex: number; quantity: number; price: number }[];
  /** flight items: the offer came from the Duffel test API (display-only, never sent) */
  testMode?: boolean;
  /** hotel items: the stay (display only, never sent) */
  stay?: { checkIn: string; checkOut: string };
  /** car items: pickup branch name, bus items: company name (display only, never sent) */
  place?: string;
  /** fields of the single-order endpoint of the vertical, flat */
  request: Record<string, unknown>;
}

/** Pre-account-scoping key: its content belongs to an unknown user, so it is deleted and never adopted. */
export const LEGACY_CART_KEY = 'waylo_cart';
export const CART_KEY_PREFIX = 'waylo_cart.';

/** Per-user cart key; null without a user (guests have no persisted cart). */
export function cartKey(userId: string | null | undefined): string | null {
  return userId ? `${CART_KEY_PREFIX}${userId}` : null;
}

export const CART_MAX_ITEMS = 10;

export function addItem(items: CartItem[], item: CartItem): CartItem[] {
  if (items.length >= CART_MAX_ITEMS) return items;
  const key = JSON.stringify([item.vertical, item.request]);
  if (items.some(i => JSON.stringify([i.vertical, i.request]) === key)) return items;
  return [...items, item];
}

export function removeItem(items: CartItem[], id: string): CartItem[] {
  return items.filter(i => i.id !== id);
}

/** Sums per currency; the server rejects mixed currencies, the cart page warns instead. */
export function totalsByCurrency(items: CartItem[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of items) {
    if (i.amount == null || !i.currency) continue;
    out[i.currency] = (out[i.currency] ?? 0) + i.amount;
  }
  return out;
}

export function hasMixedCurrency(items: CartItem[]): boolean {
  return new Set(items.map(i => i.currency).filter(Boolean)).size > 1;
}

/**
 * A name the backend accepts as hotel lead guest (package-booking guestName: 1-80 letters incl. Turkish, spaces,
 * hyphen, apostrophe). Account names are only checked for not-blank at registration, so they can contain digits.
 */
export function isValidGuestName(v: string | null | undefined): boolean {
  const t = (v ?? '').trim();
  return t.length > 0 && t.length <= 80 && /^[\p{L} '\-]+$/u.test(t);
}

/**
 * Package order body. A hotel item carries the lead guest name (F31: the hotel desk must see who is coming); the cart
 * has no guest form, so it is the logged-in customer's name, sent only when the backend would accept it. The name is
 * optional: an account name like "Musteri E2E" must never block the purchase (seen in e2e 2026-11-26).
 */
export function toPackageRequest(items: CartItem[], promoCode?: string, guest?: { firstName?: string | null; lastName?: string | null }) {
  const first = isValidGuestName(guest?.firstName) ? guest!.firstName!.trim() : undefined;
  const last = isValidGuestName(guest?.lastName) ? guest!.lastName!.trim() : undefined;
  return {
    items: items.map(i => ({
      vertical: i.vertical,
      ...i.request,
      ...(i.vertical === 'HOTEL' && first ? { guestFirstName: first } : {}),
      ...(i.vertical === 'HOTEL' && last ? { guestLastName: last } : {}),
    })),
    ...(promoCode && promoCode.trim() ? { promoCode: promoCode.trim() } : {}),
  };
}

export function parseCart(raw: string | null): CartItem[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter((i): i is CartItem => !!i && typeof i === 'object' && typeof (i as CartItem).id === 'string'
      && typeof (i as CartItem).vertical === 'string' && typeof (i as CartItem).request === 'object');
  } catch {
    return [];
  }
}

export function itemIndexMessage(index: unknown, items: CartItem[]): string | null {
  if (typeof index !== 'number' || index < 0 || index >= items.length) return null;
  return `${index + 1}. kalem (${items[index].label})`;
}

/** Id of the signed-in user, read from the session the auth layer stores. */
export function currentUserId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    // D73: the session is in sessionStorage when "Beni hatırla" was off, otherwise in localStorage.
    const raw = window.sessionStorage?.getItem('waylo_user') ?? window.localStorage.getItem('waylo_user');
    const u = JSON.parse(raw ?? 'null') as { id?: unknown } | null;
    return u && typeof u.id === 'string' ? u.id : null;
  } catch {
    return null;
  }
}

type Row = Record<string, unknown>;

/** Request key that holds the passenger rows: bus `passengers`, group flight `flightPassengers`. Old flat flight items: none. */
function passengerKey(item: CartItem): 'passengers' | 'flightPassengers' | null {
  if (item.vertical === 'BUS') return 'passengers';
  if (item.vertical === 'FLIGHT' && Array.isArray(item.request.flightPassengers)) return 'flightPassengers';
  return null;
}

function busPassengers(item: CartItem): Row[] | null {
  if (item.vertical === 'FLIGHT' && !passengerKey(item)) return [item.request]; // old flat item: one passenger, identity fields on the request
  const key = passengerKey(item);
  const p = key ? item.request[key] : null;
  if (!key || !Array.isArray(p)) return null;
  return p.filter((x): x is Row => !!x && typeof x === 'object');
}

/** Passenger rows of a BUS / FLIGHT item (empty for other verticals). */
export function cartPassengerRows(item: CartItem): Row[] {
  return busPassengers(item) ?? [];
}

/** Passenger count shown for a flight cart item: group rows, old flat items = 1. */
export function flightItemPassengers(item: CartItem): number {
  return item.vertical === 'FLIGHT' ? Math.max(1, cartPassengerRows(item).length) : 0;
}

/**
 * Identity numbers are personal data (PASSENGER-IDENTITY-CONTRACT): never persisted. Copy of the cart safe to store,
 * no bus passenger carries identityNumber. Input is not mutated.
 */
/** DUFFEL flight items carry the passport number at item level: personal data, never persisted either. */
function dropPassportNumber(item: CartItem): CartItem {
  if (item.vertical !== 'FLIGHT' || !('passportNumber' in item.request)) return item;
  const { passportNumber: _pp, ...rest } = item.request;
  void _pp;
  return { ...item, request: rest };
}

export function stripIdentities(items: CartItem[]): CartItem[] {
  return items.map(dropPassportNumber).map(item => {
    const list = busPassengers(item);
    if (!list) return item;
    if (item.vertical === 'FLIGHT' && !passengerKey(item)) { const { identityNumber: _fd, ...rest } = item.request; void _fd; return { ...item, request: rest }; }
    const key = passengerKey(item) ?? 'passengers';
    const passengers = list.map(p => { const { identityNumber: _drop, passportNumber: _pp, ...rest } = p; void _drop; void _pp; return rest; });
    return { ...item, request: { ...item.request, [key]: passengers } };
  });
}

/** True when a BUS item has a passenger without an identity number. */
export function needsIdentity(item: CartItem): boolean {
  if (typeof item.request.offerId === 'string' && item.request.offerId.startsWith('DFL.')) return false; // DUFFEL asks no TCKN
  const list = busPassengers(item);
  if (!list) return false;
  return list.length === 0 || list.some(p => typeof p.identityNumber !== 'string' || p.identityNumber.trim() === '');
}

/** Item with the passenger identity fields (by index) replaced; nationality only for passports. */
export function withIdentities(item: CartItem,
  inputs: { identityType: 'TCKN' | 'PASSPORT'; identityNumber: string; nationality?: string | null }[]): CartItem {
  const list = busPassengers(item);
  if (!list) return item;
  if (item.vertical === 'FLIGHT' && !passengerKey(item)) {
    const { identityType: _ft, identityNumber: _fn, nationality: _fc, ...rest } = item.request;
    void _ft; void _fn; void _fc;
    const inp = inputs[0];
    if (!inp) return { ...item, request: rest };
    return { ...item, request: inp.identityType === 'TCKN'
      ? { ...rest, identityType: 'TCKN', identityNumber: inp.identityNumber }
      : { ...rest, identityType: 'PASSPORT', identityNumber: inp.identityNumber, nationality: inp.nationality ?? '' } };
  }
  const passengers = list.map((p, i) => {
    const { identityType: _t, identityNumber: _n, nationality: _c, ...rest } = p;
    void _t; void _n; void _c;
    const inp = inputs[i];
    if (!inp) return rest;
    return inp.identityType === 'TCKN'
      ? { ...rest, identityType: 'TCKN', identityNumber: inp.identityNumber }
      : { ...rest, identityType: 'PASSPORT', identityNumber: inp.identityNumber, nationality: inp.nationality ?? '' };
  });
  return { ...item, request: { ...item.request, [passengerKey(item) ?? 'passengers']: passengers } };
}

/** Session memory (lost on reload): full bus items with identities, and ids restored without them. */
const memoryItems = new Map<string, CartItem>();
const pendingIds = new Set<string>();

/** Test hook: forgets the session memory. */
export function resetCartMemory(): void {
  memoryItems.clear();
  pendingIds.clear();
}

/** Stored items back to a usable cart: session identities restored by id, the others marked as pending. */
export function restoreIdentities(stored: CartItem[]): CartItem[] {
  return stored.map(item => {
    if (item.vertical !== 'BUS' && item.vertical !== 'FLIGHT') return item;
    const mem = memoryItems.get(item.id);
    if (mem) return pendingIds.has(item.id) ? { ...mem, identityPending: true } : mem;
    const stripped = stripIdentities([item])[0];
    if (needsIdentity(stripped)) pendingIds.add(item.id);
    return pendingIds.has(item.id) ? { ...stripped, identityPending: true } : stripped;
  });
}

export function loadCart(userId: string | null = currentUserId()): CartItem[] {
  if (typeof window === 'undefined') return [];
  window.localStorage.removeItem(LEGACY_CART_KEY);
  const key = cartKey(userId);
  return key ? restoreIdentities(parseCart(window.localStorage.getItem(key))) : [];
}

export function saveCart(items: CartItem[], userId: string | null = currentUserId()): void {
  const key = cartKey(userId);
  if (!key) return;
  memoryItems.clear();
  for (const i of items) if (i.vertical === 'BUS' || i.vertical === 'FLIGHT') memoryItems.set(i.id, i);
  window.localStorage.setItem(key, JSON.stringify(stripIdentities(items)));
  window.dispatchEvent(new Event('waylo-cart'));
}

/** Logout: drops the user's persisted cart (call before the session is removed). */
export function clearCart(userId: string | null = currentUserId()): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(LEGACY_CART_KEY);
  const key = cartKey(userId);
  if (key) window.localStorage.removeItem(key);
  resetCartMemory();
}

export function addToCart(item: Omit<CartItem, 'id'>): boolean {
  const before = loadCart();
  const next = addItem(before, { ...item, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` });
  saveCart(next);
  return next.length > before.length;
}

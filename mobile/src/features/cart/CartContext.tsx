import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { loadCart, saveCart } from './storage';
import type { CartItem } from '@/api';
import { isValidGuestName } from './guest';
import { withIdentities, withPassportNumbers } from './identity';
import type { IdentityInput } from '@/features/bus/identity';
import { checkoutPackageField, type PackageTag } from '@/features/packages/curatedPackages';
import { tagFollowsHotel } from '@/features/packages/packagePlan';

const MAX_ITEMS = 10;

interface CartState {
  items: CartItem[];
  /** false when duplicate or cart full */
  add(item: Omit<CartItem, 'id'>): boolean;
  remove(id: string): void;
  replace(id: string, item: Omit<CartItem, 'id'>): void;
  /** Memory-only: sets the passenger identities of a bus item (never persisted). */
  setIdentities(id: string, inputs: IdentityInput[]): void;
  /** Memory-only: sets the passport numbers of a DUFFEL item whose offer asked for them (PERSONA-FIXES-CONTRACT 7.2). */
  setPassports(id: string, numbers: string[]): void;
  clear(): void;
  /** D118 cart-level "Hazır paket" tag (memory only); checkout sends its id. */
  packageTag: PackageTag | null;
  setPackageTag(tag: PackageTag | null, hotelName?: string | null): void;
}

const Ctx = createContext<CartState | null>(null);

/** Cart persisted in AsyncStorage (never tokens). Prices shown are the offers the user saw, the server re-prices at checkout. */
export function CartProvider({ children }: { children: ReactNode }) {
  const userId = useAuth().user?.id ?? null;
  const [items, setItems] = useState<CartItem[]>([]);
  const [packageTag, setTag] = useState<PackageTag | null>(null);
  const [packageHotel, setPackageHotel] = useState<string | null>(null);
  const hydrated = useRef(false);
  // PERSONA-FIXES 8.1: a different account resets only the cart's own state, the children stay mounted
  // (SessionScope decides whether the rest of the tree is personal and must go).
  const [owner, setOwner] = useState(userId);
  if (owner !== userId) {
    setOwner(userId);
    setItems([]);
    setTag(null);
    setPackageHotel(null);
  }
  const setPackageTag = useCallback((tag: PackageTag | null, hotelName?: string | null) => {
    setTag(tag);
    setPackageHotel(tag ? hotelName ?? null : null);
  }, []);
  // The cart belongs to one account: switching or leaving the account drops the in-memory items first.
  // Declared before the load and save effects, so nothing of the old account is written under the new one.
  useEffect(() => { hydrated.current = false; }, [userId]);
  useEffect(() => {
    let alive = true;
    loadCart(userId).then((saved) => {
      if (!alive) return;
      // merge: anything added before hydration finished wins
      setItems((cur) => (cur.length ? [...saved, ...cur].slice(0, MAX_ITEMS) : saved));
      hydrated.current = true;
    });
    return () => { alive = false; };
  }, [userId]);
  useEffect(() => { if (hydrated.current) void saveCart(userId, items); }, [items, userId]);
  // The tag follows the package hotel: another hotel in the cart drops it quietly.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the tag follows the package hotel
    if (packageTag && !tagFollowsHotel(items, packageHotel)) setPackageTag(null);
  }, [items, packageTag, packageHotel, setPackageTag]);
  const add = useCallback((item: Omit<CartItem, 'id'>) => {
    let ok = false;
    setItems((cur) => {
      // the same item twice is a double press; a deliberate second car of a large party carries copy (y4)
      const key = JSON.stringify([item.vertical, item.request, item.copy ?? 0]);
      if (cur.length >= MAX_ITEMS || cur.some((i) => JSON.stringify([i.vertical, i.request, i.copy ?? 0]) === key)) return cur;
      ok = true;
      return [...cur, { ...item, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }];
    });
    return ok;
  }, []);
  const remove = useCallback((id: string) => setItems((c) => {
    const next = c.filter((i) => i.id !== id);
    // An emptied cart drops the package tag.
    if (next.length === 0) setPackageTag(null);
    return next;
  }), [setPackageTag]);
  /** Swaps an item in place (same position, same id), e.g. a fresh hotel offer for the same stay. */
  const replace = useCallback((id: string, item: Omit<CartItem, 'id'>) => setItems((c) => c.map((i) => (i.id === id ? { ...item, id } : i))), []);
  const setIdentities = useCallback((id: string, inputs: IdentityInput[]) => setItems((c) => c.map((i) => (i.id === id ? withIdentities(i, inputs) : i))), []);
  const setPassports = useCallback((id: string, numbers: string[]) => setItems((c) => c.map((i) => (i.id === id ? withPassportNumbers(i, numbers) : i))), []);
  const clear = useCallback(() => { setItems([]); setPackageTag(null); }, [setPackageTag]);
  const value = useMemo(() => ({ items, add, remove, replace, setIdentities, setPassports, clear, packageTag, setPackageTag }), [items, add, remove, replace, setIdentities, setPassports, clear, packageTag, setPackageTag]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): CartState {
  const v = useContext(Ctx);
  if (!v) throw new Error('CartProvider missing');
  return v;
}

/**
 * DECISIONS-3112 8.3: the cart keeps a TOUR item flat (travellers at the top, so identities are stripped like bus
 * passengers); the package order wants them under `tour`.
 */
export function tourPackageItem(r: Record<string, unknown>) {
  const { contactPhone, contactEmail, departureId, singleRooms, travellers } = r;
  return { vertical: 'TOUR' as const, contactPhone, contactEmail, tour: { departureId, singleRooms, travellers } };
}

/** Wire shape of POST /api/orders/package. */
export function toPackageRequest(items: CartItem[], promoCode?: string, guest?: { firstName?: string | null; lastName?: string | null }, tag?: PackageTag | null) {
  // Hotel lead guest: only a name the backend would accept, never blocks the purchase.
  const first = isValidGuestName(guest?.firstName) ? guest!.firstName!.trim() : undefined;
  const last = isValidGuestName(guest?.lastName) ? guest!.lastName!.trim() : undefined;
  return {
    items: items.map((i) => (i.vertical === 'TOUR' ? tourPackageItem(i.request) : {
      vertical: i.vertical,
      ...i.request,
      ...(i.vertical === 'HOTEL' && first ? { guestFirstName: first } : {}),
      ...(i.vertical === 'HOTEL' && last ? { guestLastName: last } : {}),
    })),
    ...(promoCode && promoCode.trim() ? { promoCode: promoCode.trim().toUpperCase() } : {}),
    ...checkoutPackageField(tag),
  };
}

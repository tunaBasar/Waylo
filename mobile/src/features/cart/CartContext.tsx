import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { loadCart, saveCart } from './storage';
import type { CartItem } from '@/api';
import { isValidGuestName } from './guest';
import { withIdentities } from './identity';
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
  clear(): void;
  /** D118 cart-level "Hazır paket" tag (memory only); checkout sends its id. */
  packageTag: PackageTag | null;
  setPackageTag(tag: PackageTag | null, hotelName?: string | null): void;
}

const Ctx = createContext<CartState | null>(null);

/** Cart persisted in AsyncStorage (never tokens). Prices shown are the offers the user saw, the server re-prices at checkout. */
export function CartProvider({ children }: { children: ReactNode }) {
  // key: a different account gets a fresh in-memory cart, so items never carry over between accounts
  const userId = useAuth().user?.id ?? null;
  return <CartScope key={userId ?? 'guest'} userId={userId}>{children}</CartScope>;
}

function CartScope({ userId, children }: { userId: string | null; children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [packageTag, setTag] = useState<PackageTag | null>(null);
  const [packageHotel, setPackageHotel] = useState<string | null>(null);
  const setPackageTag = useCallback((tag: PackageTag | null, hotelName?: string | null) => {
    setTag(tag);
    setPackageHotel(tag ? hotelName ?? null : null);
  }, []);
  const hydrated = useRef(false);
  // The cart belongs to one account: switching or leaving the account drops the in-memory items first.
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
    if (packageTag && !tagFollowsHotel(items, packageHotel)) setPackageTag(null);
  }, [items, packageTag, packageHotel, setPackageTag]);
  const add = useCallback((item: Omit<CartItem, 'id'>) => {
    let ok = false;
    setItems((cur) => {
      const key = JSON.stringify([item.vertical, item.request]);
      if (cur.length >= MAX_ITEMS || cur.some((i) => JSON.stringify([i.vertical, i.request]) === key)) return cur;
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
  }), []);
  /** Swaps an item in place (same position, same id), e.g. a fresh hotel offer for the same stay. */
  const replace = useCallback((id: string, item: Omit<CartItem, 'id'>) => setItems((c) => c.map((i) => (i.id === id ? { ...item, id } : i))), []);
  const setIdentities = useCallback((id: string, inputs: IdentityInput[]) => setItems((c) => c.map((i) => (i.id === id ? withIdentities(i, inputs) : i))), []);
  const clear = useCallback(() => { setItems([]); setPackageTag(null); }, []);
  const value = useMemo(() => ({ items, add, remove, replace, setIdentities, clear, packageTag, setPackageTag }), [items, add, remove, replace, setIdentities, clear, packageTag, setPackageTag]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): CartState {
  const v = useContext(Ctx);
  if (!v) throw new Error('CartProvider missing');
  return v;
}

/** Wire shape of POST /api/orders/package. */
export function toPackageRequest(items: CartItem[], promoCode?: string, guest?: { firstName?: string | null; lastName?: string | null }, tag?: PackageTag | null) {
  // Hotel lead guest: only a name the backend would accept, never blocks the purchase.
  const first = isValidGuestName(guest?.firstName) ? guest!.firstName!.trim() : undefined;
  const last = isValidGuestName(guest?.lastName) ? guest!.lastName!.trim() : undefined;
  return {
    items: items.map((i) => ({
      vertical: i.vertical,
      ...i.request,
      ...(i.vertical === 'HOTEL' && first ? { guestFirstName: first } : {}),
      ...(i.vertical === 'HOTEL' && last ? { guestLastName: last } : {}),
    })),
    ...(promoCode && promoCode.trim() ? { promoCode: promoCode.trim().toUpperCase() } : {}),
    ...checkoutPackageField(tag),
  };
}

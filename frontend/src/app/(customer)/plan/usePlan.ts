'use client';

import { useCallback, useEffect, useState } from 'react';
import { loadCart, type CartItem } from '@/lib/cart';
import { loadPlan, savePlan, type PlanState } from '@/lib/plan';
import { saveTrip } from '@/lib/use-trip-context';

/** Plan from sessionStorage (read after mount, so server and first client render agree). */
export function usePlan() {
  const [plan, setPlanState] = useState<PlanState | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    void Promise.resolve().then(() => { setPlanState(loadPlan()); setLoaded(true); });
  }, []);
  const setPlan = useCallback((next: PlanState) => {
    savePlan(next);
    setPlanState(next);
    // A stay chosen in the planner fills the other search forms afterwards (TRIP-CONTEXT-CONTRACT 3).
    if (next.checkIn && next.checkOut) {
      saveTrip({ city: next.hotel?.city ?? next.city, start: next.checkIn, end: next.checkOut, adults: next.adults,
        childAges: next.childAges ?? null, infantAges: next.infantAges ?? null }, 'HOTEL');
    }
  }, []);
  return { plan, loaded, setPlan };
}

/** Cart items, refreshed when the cart changes (saveCart dispatches "waylo-cart") or the tab regains focus. */
export function useCartItems(): CartItem[] {
  const [items, setItems] = useState<CartItem[]>([]);
  useEffect(() => {
    const refresh = () => setItems(loadCart());
    void Promise.resolve().then(refresh);
    window.addEventListener('waylo-cart', refresh);
    window.addEventListener('focus', refresh);
    return () => { window.removeEventListener('waylo-cart', refresh); window.removeEventListener('focus', refresh); };
  }, []);
  return items;
}

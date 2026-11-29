'use client';

import { useCallback, useEffect, useState } from 'react';
import { loadCart, type CartItem } from '@/lib/cart';
import { loadPlan, savePlan, type PlanState } from '@/lib/plan';

/** Plan from sessionStorage (read after mount, so server and first client render agree). */
export function usePlan() {
  const [plan, setPlanState] = useState<PlanState | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    void Promise.resolve().then(() => { setPlanState(loadPlan()); setLoaded(true); });
  }, []);
  const setPlan = useCallback((next: PlanState) => { savePlan(next); setPlanState(next); }, []);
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

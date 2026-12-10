'use client';

import { useCallback, useEffect, useState } from 'react';
import { loadCart, type CartItem } from '@/lib/cart';

/** The stored cart, refreshed on the cart's own 'waylo-cart' event (same source as the cart page). */
export function useCartItems(): { items: CartItem[]; ready: boolean } {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(() => setItems(loadCart()), []);
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    refresh();
    setReady(true);
    window.addEventListener('waylo-cart', refresh);
    return () => window.removeEventListener('waylo-cart', refresh);
  }, [refresh]);
  /* eslint-enable react-hooks/set-state-in-effect */
  return { items, ready };
}

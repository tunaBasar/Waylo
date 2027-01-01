'use client';

import { useEffect } from 'react';

/**
 * D134: admin lists open pre-filtered from a link (?q=...), e.g. from a support case to the customer's orders.
 * Read once after mount (no useSearchParams, so the page needs no Suspense boundary).
 */
export function useInitialQuery(set: (q: string) => void) {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q');
    if (q) set(q);
  }, [set]);
}

/** Search text for a link to an order: its 8 character number. */
export const orderQuery = (orderId: string) => orderId.slice(0, 8);

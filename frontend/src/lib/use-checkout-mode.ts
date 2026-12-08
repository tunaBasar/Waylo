'use client';

import { useEffect, useState } from 'react';
import { hostedPayApi, type CheckoutMode } from './hosted-pay';

/** Side-effect free GET /api/payments/checkout-mode: null while loading, TEST_BUTTONS when the call fails (the pay call then shows the real error). */
export function useCheckoutMode(): CheckoutMode | null {
  const [mode, setMode] = useState<CheckoutMode | null>(null);
  useEffect(() => {
    let alive = true;
    hostedPayApi.mode()
      .then(r => { if (alive) setMode(r.data?.checkoutMode === 'HOSTED_PAGE' ? 'HOSTED_PAGE' : 'TEST_BUTTONS'); })
      .catch(() => { if (alive) setMode('TEST_BUTTONS'); });
    return () => { alive = false; };
  }, []);
  return mode;
}

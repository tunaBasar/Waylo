'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** After this long without an answer the payment button says that the result is being checked (y10 01.01.2027). */
export const PAY_SLOW_MS = 8000;
/** While the line is gone the true state is asked again this often (and at once when the browser says it is back). */
export const PAY_RECHECK_MS = 10_000;

/**
 * A payment whose answer is slow or lost: `checking` is true 8 s after `start()` and stays true after `lost()` until the
 * order has been read again (`recheck` is called when the browser is online again and every 10 s); `settled()` ends it.
 * While `checking` the pay buttons stay disabled, so a lost answer never leads to a second payment.
 */
export function usePayWatch(recheck: () => void) {
  const [checking, setChecking] = useState(false);
  const [waitingForLine, setWaitingForLine] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recheckRef = useRef(recheck);
  useEffect(() => { recheckRef.current = recheck; });

  const start = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setChecking(true), PAY_SLOW_MS);
  }, []);
  const settled = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setChecking(false);
    setWaitingForLine(false);
  }, []);
  const lost = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setChecking(true);
    setWaitingForLine(true);
  }, []);

  useEffect(() => {
    if (!waitingForLine) return;
    const ask = () => { if (typeof navigator === 'undefined' || navigator.onLine !== false) recheckRef.current(); };
    window.addEventListener('online', ask);
    const poll = setInterval(ask, PAY_RECHECK_MS);
    return () => { window.removeEventListener('online', ask); clearInterval(poll); };
  }, [waitingForLine]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return { checking, waitingForLine, start, settled, lost };
}

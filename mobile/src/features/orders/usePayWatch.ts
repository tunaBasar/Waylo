import { useCallback, useEffect, useRef, useState } from 'react';

/** App twin of frontend/src/lib/use-pay-watch.ts (y10): the same 8 s and 10 s, the online state comes from the app. */
export const PAY_SLOW_MS = 8000;
export const PAY_RECHECK_MS = 10_000;

/**
 * A payment whose answer is slow or lost: `checking` is true 8 s after `start()` and stays true after `lost()` until the
 * order has been read again (`recheck` runs when the phone is online again and every 10 s); `settled()` ends it. While
 * `checking` the pay buttons stay disabled, so a lost answer never leads to a second payment.
 */
export function usePayWatch(recheck: () => void, online: boolean) {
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
    if (online) recheckRef.current();
    const poll = setInterval(() => { if (online) recheckRef.current(); }, PAY_RECHECK_MS);
    return () => clearInterval(poll);
  }, [waitingForLine, online]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return { checking, waitingForLine, start, settled, lost };
}

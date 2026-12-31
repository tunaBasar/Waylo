'use client';

import { useEffect, useEffectEvent } from 'react';
import { watchPageRestore } from '@/lib/page-shown';

/**
 * Runs `reset` each time the page becomes visible again: when it mounts, when a hidden page comes back (an effect of a
 * React Activity runs again when it is shown) and when the browser restores it from the back-forward cache.
 * Use it for state set right before leaving (busy buttons, one-time guards, open dialogs, notices of the last visit).
 */
export function usePageShown(reset: () => void): void {
  const run = useEffectEvent(reset);
  useEffect(() => {
    run();
    return watchPageRestore(window, run);
  }, []);
}

import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';

/**
 * Twin of the web's lib/use-page-shown: runs `reset` each time the screen becomes visible again. A stack screen left with
 * router.push stays mounted behind the next one and comes back with the state of the moment it was left (a sent form,
 * a "done" notice); the focus effect runs on the first focus and on every return.
 */
export function usePageShown(reset: () => void): void {
  const latest = useRef(reset);
  useEffect(() => { latest.current = reset; });
  useFocusEffect(useCallback(() => { latest.current(); }, []));
}

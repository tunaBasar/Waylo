import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { RecentKind, RecentStore } from './helpers';
import { clearRecentKind, loadRecent, saveRecent } from './storage';

/** List of one vertical, reloaded whenever the screen gains focus; logout clears the storage. */
export function useRecent<K extends RecentKind>(kind: K) {
  const [items, setItems] = useState<RecentStore[K]>([] as RecentStore[K]);
  // Chips may be saved on another screen/tab that stays mounted: reload on every focus.
  useFocusEffect(useCallback(() => {
    let live = true;
    void loadRecent().then((s) => { if (live) setItems(s[kind]); });
    return () => { live = false; };
  }, [kind]));
  const add = useCallback((entry: RecentStore[K][number]) => { void saveRecent(kind, entry).then(setItems); }, [kind]);
  const clear = useCallback(() => { setItems([] as RecentStore[K]); void clearRecentKind(kind); }, [kind]);
  return { items, add, clear };
}

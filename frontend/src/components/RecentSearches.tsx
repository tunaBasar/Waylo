'use client';

import { useCallback, useEffect, useState } from 'react';
import { chipLabel, chipText, clearRecent, loadRecent, saveRecent } from '@/lib/recent-searches';
import type { RecentKind, RecentMap } from '@/lib/recent-searches';

/** List state for one vertical. Read after mount so server and client markup match. */
export function useRecentSearches<K extends RecentKind>(kind: K) {
  const [items, setItems] = useState<RecentMap[K][]>([]);
  useEffect(() => { void Promise.resolve().then(() => setItems(loadRecent(kind))); }, [kind]);
  const save = useCallback((entry: RecentMap[K]) => setItems(saveRecent(kind, entry)), [kind]);
  const clear = useCallback(() => { clearRecent(kind); setItems([]); }, [kind]);
  return { items, save, clear };
}

interface Props<K extends RecentKind> {
  kind: K;
  items: RecentMap[K][];
  onPick: (entry: RecentMap[K]) => void;
  onClear: () => void;
}

export function RecentSearches<K extends RecentKind>({ kind, items, onPick, onClear }: Props<K>) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1" data-testid="recent-searches">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-on-surface-variant">Son aramalar</span>
        <button type="button" onClick={onClear} aria-label="Son aramalari temizle"
          className="min-h-[44px] px-2 text-xs text-on-surface-variant underline hover:text-on-surface">
          Temizle
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {items.map((entry, i) => (
          <button key={`${i}-${chipText(kind, entry)}`} type="button" onClick={() => onPick(entry)} aria-label={chipLabel(kind, entry)}
            className="min-h-[44px] rounded-full bg-surface-container-lowest px-3 text-xs font-medium text-on-surface-variant shadow-sm transition-colors hover:bg-surface-container">
            {chipText(kind, entry)}
          </button>
        ))}
      </div>
    </div>
  );
}

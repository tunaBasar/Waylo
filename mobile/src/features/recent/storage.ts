import AsyncStorage from '@react-native-async-storage/async-storage';
import { isoDate } from '@/features/dates';
import { addRecent, dropPast, emptyRecent, parseRecent, type RecentKind, type RecentStore } from './helpers';

/** Device-only recent searches, one JSON object with a list per vertical. No tokens, names, identities or prices. */
export const RECENT_KEY = 'waylo.recentSearches.v1';

export async function loadRecent(now: Date = new Date()): Promise<RecentStore> {
  try {
    const s = parseRecent(await AsyncStorage.getItem(RECENT_KEY));
    const today = isoDate(now);
    return { hotel: dropPast('hotel', s.hotel, today), flight: dropPast('flight', s.flight, today), car: dropPast('car', s.car, today), bus: dropPast('bus', s.bus, today) };
  } catch { return emptyRecent(); }
}

async function write(s: RecentStore): Promise<void> {
  try { await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(s)); } catch { /* storage failure: list stays in memory */ }
}

/** Saves one search (read-modify-write) and returns the new list of that vertical. */
export async function saveRecent<K extends RecentKind>(kind: K, entry: RecentStore[K][number]): Promise<RecentStore[K]> {
  const s = await loadRecent();
  const next = addRecent(kind, s[kind], entry);
  await write({ ...s, [kind]: next });
  return next;
}

export async function clearRecentKind(kind: RecentKind): Promise<void> {
  const s = await loadRecent();
  await write({ ...s, [kind]: [] });
}

/** Logout: drops every vertical (shared devices). */
export async function clearRecentSearches(): Promise<void> {
  try { await AsyncStorage.removeItem(RECENT_KEY); } catch { /* ignore */ }
}

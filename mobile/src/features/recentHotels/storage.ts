import AsyncStorage from '@react-native-async-storage/async-storage';
import { addRecentHotel, parseRecentHotels, type RecentHotel } from './helpers';

export const RECENT_HOTELS_KEY = 'waylo.recentHotels.v1';

export async function loadRecentHotels(): Promise<RecentHotel[]> {
  try { return parseRecentHotels(await AsyncStorage.getItem(RECENT_HOTELS_KEY)); } catch { return []; }
}

/** Read-modify-write; returns the new list. */
export async function saveRecentHotel(entry: RecentHotel): Promise<RecentHotel[]> {
  const next = addRecentHotel(await loadRecentHotels(), entry);
  try { await AsyncStorage.setItem(RECENT_HOTELS_KEY, JSON.stringify(next)); } catch { /* list stays in memory */ }
  return next;
}

/** Logout: shared devices. */
export async function clearRecentHotels(): Promise<void> {
  try { await AsyncStorage.removeItem(RECENT_HOTELS_KEY); } catch { /* ignore */ }
}

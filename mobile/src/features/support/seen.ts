import AsyncStorage from '@react-native-async-storage/async-storage';

/** Support block A2: when the customer last opened each case, on this device (case id -> ISO time). */
const KEY = 'waylo.support.seen.v1';

export async function loadSeen(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v: unknown = raw ? JSON.parse(raw) : {};
    return v && typeof v === 'object' ? (v as Record<string, string>) : {};
  } catch { return {}; }
}

export async function markSeen(id: string): Promise<void> {
  const seen = await loadSeen();
  seen[id] = new Date().toISOString();
  await AsyncStorage.setItem(KEY, JSON.stringify(seen)).catch(() => {});
}

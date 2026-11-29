/**
 * Pure helpers for the hydration-safe auth bootstrap (F78). The server and the first client render
 * both start from {@link INITIAL_SESSION}; the stored session is read once after mount.
 */

export interface StoredUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  emailVerified: boolean;
}

export interface SessionState<U = StoredUser> {
  user: U | null;
  token: string | null;
  loading: boolean;
}

/** What the server renders and what the first client render must equal: nobody known yet. */
export const INITIAL_SESSION: SessionState = { user: null, token: null, loading: true };

interface ReadableStorage {
  getItem(key: string): string | null;
}

/** Reads the persisted session. Broken or missing user JSON means guest (same as the old initialisers). */
export function readStoredSession(storage: ReadableStorage | null | undefined): SessionState {
  if (!storage) return { user: null, token: null, loading: false };
  let user: StoredUser | null = null;
  try {
    const raw = storage.getItem('waylo_user');
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    user = parsed && typeof parsed === 'object' ? (parsed as StoredUser) : null;
  } catch {
    user = null;
  }
  let token: string | null = null;
  try { token = storage.getItem('waylo_token'); } catch { token = null; }
  return { user, token, loading: false };
}

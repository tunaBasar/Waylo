/** The destination a guest was heading to when they signed up: survives e-mail verification (may open in a new tab). */
export const PENDING_NEXT_KEY = 'waylo_pending_next';
export const PENDING_NEXT_TTL_MS = 24 * 60 * 60 * 1000;

export type NextStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Safe local path, or null (same rule as KeepNextLink.safeNext). */
export function safePath(next: string | null | undefined): string | null {
  // control characters too: a browser drops tab/CR/LF, so "/\t/evil.org" would become "//evil.org" (sweep 01.01.2027)
  return next && LOCAL_PATH.test(next) ? next : null;
}

/** "/" plus a path that is not "//" or "/\", with no backslash and no control character anywhere. */
const LOCAL_PATH = /^\/(?![/\\])[^\u0000-\u001f\u007f\\]*$/;

function defaultStorage(): NextStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function savePendingNext(next: string | null | undefined, now = Date.now(), storage: NextStorage | null = defaultStorage()): void {
  const path = safePath(next);
  if (!path || !storage) return;
  try {
    storage.setItem(PENDING_NEXT_KEY, JSON.stringify({ path, savedAt: now }));
  } catch {
    // storage full or blocked: the destination just falls back to the default landing
  }
}

export function clearPendingNext(storage: NextStorage | null = defaultStorage()): void {
  try {
    storage?.removeItem(PENDING_NEXT_KEY);
  } catch {
    // nothing to clear
  }
}

/** The pending destination when it is safe and younger than 24 hours; an expired or broken entry is removed. */
export function readPendingNext(now = Date.now(), storage: NextStorage | null = defaultStorage()): string | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PENDING_NEXT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { path?: unknown; savedAt?: unknown };
    const path = typeof parsed.path === 'string' ? safePath(parsed.path) : null;
    const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : NaN;
    if (path && Number.isFinite(savedAt) && now - savedAt >= 0 && now - savedAt < PENDING_NEXT_TTL_MS) return path;
    storage.removeItem(PENDING_NEXT_KEY);
  } catch {
    clearPendingNext(storage);
  }
  return null;
}

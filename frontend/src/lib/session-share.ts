/**
 * D73 keeps a session without "Beni hatırla" in sessionStorage (closing the browser ends it). sessionStorage is per tab,
 * so a new tab (contract link, target=_blank, a link from our mails) saw nobody signed in. Here the tabs of one browser
 * talk over a same-origin BroadcastChannel:
 *  - a tab without a session asks the open tabs and waits a short moment before the login redirect;
 *  - a sign-out reaches every tab;
 *  - a refresh runs under a Web Lock and its new tokens go to every tab, so two tabs never spend the same refresh
 *    token and sign each other out (the one that waited sees the new token and skips its own refresh).
 * Nothing goes into localStorage, so D73 stays: the last tab closed, the session is gone.
 */
import { SESSION_KEYS, getSessionItem, saveSession, sessionArea, setSessionItem, type SessionKey } from './api';

export const SESSION_CHANNEL = 'waylo-session';
/** How long a new tab waits for an answer before it counts as signed out. */
export const SESSION_ASK_MS = 350;

type Msg =
  | { type: 'ask'; id: string }
  | { type: 'give'; id: string; values: Record<SessionKey, string> }
  | { type: 'tokens'; token: string; refresh: string }
  | { type: 'logout' };

function channel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(SESSION_CHANNEL);
  } catch {
    return null;
  }
}

function post(msg: Msg): void {
  const ch = channel();
  if (!ch) return;
  ch.postMessage(msg);
  ch.close();
}

/** The session of this tab when it has one (either storage), for an asking tab. */
function currentValues(): Record<SessionKey, string> | null {
  const out = {} as Record<SessionKey, string>;
  for (const k of SESSION_KEYS) {
    const v = getSessionItem(k);
    if (v === null) return null;
    out[k] = v;
  }
  return out;
}

/**
 * Asks the open tabs for their session. An answer is stored in this tab's sessionStorage (a remembered session is in
 * localStorage and needs no asking) and returned; null after `waitMs` without an answer.
 */
export function askOpenTabs(waitMs = SESSION_ASK_MS): Promise<Record<SessionKey, string> | null> {
  const ch = channel();
  if (!ch) return Promise.resolve(null);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return new Promise(resolve => {
    const done = (v: Record<SessionKey, string> | null) => { clearTimeout(timer); ch.close(); resolve(v); };
    const timer = setTimeout(() => done(null), waitMs);
    ch.onmessage = (e: MessageEvent<Msg>) => {
      const m = e.data;
      if (m?.type !== 'give' || m.id !== id || !m.values?.waylo_token) return;
      saveSession(m.values, false);
      done(m.values);
    };
    ch.postMessage({ type: 'ask', id } satisfies Msg);
  });
}

/** Answers the asks of new tabs and applies the sign-outs and new tokens of the other tabs. Returns the cleanup. */
export function listenToOtherTabs(on: { logout: () => void; tokens?: (token: string) => void }): () => void {
  const ch = channel();
  if (!ch) return () => {};
  ch.onmessage = (e: MessageEvent<Msg>) => {
    const m = e.data;
    if (!m) return;
    if (m.type === 'ask') {
      const values = currentValues();
      if (values) ch.postMessage({ type: 'give', id: m.id, values } satisfies Msg);
    } else if (m.type === 'logout') {
      on.logout();
    } else if (m.type === 'tokens') {
      // only a tab that holds a session takes the new pair (a signed-out tab stays signed out)
      if (sessionArea() && getSessionItem('waylo_refresh') !== null) {
        setSessionItem('waylo_token', m.token);
        setSessionItem('waylo_refresh', m.refresh);
        on.tokens?.(m.token);
      }
    }
  };
  return () => ch.close();
}

export const announceLogout = (): void => post({ type: 'logout' });
export const announceTokens = (token: string, refresh: string): void => post({ type: 'tokens', token, refresh });

/**
 * Runs a refresh under the browser-wide lock "waylo-refresh". `before` is the refresh token the caller saw; when it
 * changed while waiting (another tab refreshed and sent the new pair), the refresh is skipped and counts as done.
 */
export async function withRefreshLock(before: string | null, refresh: () => Promise<boolean>): Promise<boolean> {
  const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (!locks) return refresh();
  return locks.request('waylo-refresh', async () => {
    const now = getSessionItem('waylo_refresh');
    if (now && now !== before) return true;
    const ok = await refresh();
    // give the "tokens" message a head start over the next waiter of the lock
    if (ok) await new Promise(r => setTimeout(r, 60));
    return ok;
  });
}

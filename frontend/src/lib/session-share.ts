/**
 * D73 keeps a session without "Beni hatırla" in sessionStorage (closing the browser ends it). sessionStorage is per tab,
 * so a new tab (contract link, target=_blank, a link from our mails) saw nobody signed in. Here the tabs of one browser
 * talk over a same-origin BroadcastChannel. Several accounts may be open in several tabs (admin in one, customer in the
 * next, a family on one laptop), so every message names the session it belongs to:
 *  - "ask": a tab without a session asks; the answers of about 120 ms are collected and the tab that was active last
 *    wins (a link opened from the customer's tab is the customer). A tab that was signed out on purpose does not ask
 *    (flag in its own sessionStorage, so F5 after a sign-out stays signed out); a tab whose own login lands while the
 *    answers are on the way keeps its own login;
 *  - "logout": only tabs of the same user follow;
 *  - "tokens": carries the refresh token it replaces; only a tab holding exactly that refresh token takes the new pair;
 *  - a refresh runs under a Web Lock; a waiting tab skips its refresh only when its own refresh token was replaced.
 * Nothing goes into localStorage, so D73 stays: the last tab closed, the session is gone.
 */
import { SESSION_KEYS, getSessionItem, saveSession, setSessionItem, type SessionKey } from './api';

export const SESSION_CHANNEL = 'waylo-session';
/** How long a new tab waits for a first answer before it counts as signed out. */
export const SESSION_ASK_MS = 350;
/** After the first answer: how long more answers (other accounts) are collected. */
export const SESSION_COLLECT_MS = 120;
/** sessionStorage flag of a tab signed out on purpose: it never takes a session from another tab by asking. */
export const SIGNED_OUT_KEY = 'waylo_signed_out';

type Values = Record<SessionKey, string>;
type Msg =
  | { type: 'ask'; id: string }
  | { type: 'give'; id: string; values: Values; lastActive: number }
  | { type: 'tokens'; oldRefresh: string; token: string; refresh: string }
  | { type: 'logout'; userId: string };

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

function tabStorage(): Storage | null {
  try { return globalThis.sessionStorage ?? null; } catch { return null; }
}

/** When this tab was last in front (focus, visible); set at load too. */
let lastActive = Date.now();
export function markActive(at = Date.now()): void { lastActive = at; }
export const lastActiveAt = (): number => lastActive;

/** The user id of a stored session, null without one. */
export function userIdOf(userJson: string | null | undefined): string | null {
  try {
    const id = userJson ? (JSON.parse(userJson) as { id?: unknown }).id : null;
    return id == null ? null : String(id);
  } catch {
    return null;
  }
}

/** The session of this tab when it has one (either storage), for an asking tab. */
function currentValues(): Values | null {
  const out = {} as Values;
  for (const k of SESSION_KEYS) {
    const v = getSessionItem(k);
    if (v === null) return null;
    out[k] = v;
  }
  return out;
}

export const markSignedOut = (): void => { tabStorage()?.setItem(SIGNED_OUT_KEY, '1'); };
export const clearSignedOut = (): void => { tabStorage()?.removeItem(SIGNED_OUT_KEY); };
export const signedOutOnPurpose = (): boolean => tabStorage()?.getItem(SIGNED_OUT_KEY) === '1';

/** Of several answers the one of the tab that was active last. */
export function pickAnswer(answers: readonly { values: Values; lastActive: number }[]): Values | null {
  let best: { values: Values; lastActive: number } | null = null;
  for (const a of answers) if (!best || a.lastActive > best.lastActive) best = a;
  return best?.values ?? null;
}

/**
 * Asks the open tabs for their session. The chosen answer is stored in this tab's sessionStorage and returned; null
 * after `waitMs` without an answer, for a tab signed out on purpose, or when this tab got its own login meanwhile.
 */
export function askOpenTabs(waitMs = SESSION_ASK_MS, collectMs = SESSION_COLLECT_MS): Promise<Values | null> {
  if (signedOutOnPurpose()) return Promise.resolve(null);
  const ch = channel();
  if (!ch) return Promise.resolve(null);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const answers: { values: Values; lastActive: number }[] = [];
  return new Promise(resolve => {
    let collect: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      clearTimeout(timer);
      if (collect) clearTimeout(collect);
      ch.close();
      // own login landed while the answers were on the way, or a sign-out on purpose: keep this tab's state
      if (getSessionItem('waylo_token') !== null || signedOutOnPurpose()) { resolve(null); return; }
      const values = pickAnswer(answers);
      if (values) saveSession(values, false);
      resolve(values);
    };
    const timer = setTimeout(finish, waitMs);
    ch.onmessage = (e: MessageEvent<Msg>) => {
      const m = e.data;
      if (m?.type !== 'give' || m.id !== id || !m.values?.waylo_token) return;
      answers.push({ values: m.values, lastActive: m.lastActive });
      if (!collect) collect = setTimeout(finish, collectMs);
    };
    ch.postMessage({ type: 'ask', id } satisfies Msg);
  });
}

/** Answers the asks of new tabs and applies the sign-outs and new tokens meant for this tab's session. Returns the cleanup. */
export function listenToOtherTabs(on: { logout: () => void; tokens?: (token: string) => void }): () => void {
  const ch = channel();
  if (!ch) return () => {};
  ch.onmessage = (e: MessageEvent<Msg>) => {
    const m = e.data;
    if (!m) return;
    if (m.type === 'ask') {
      const values = currentValues();
      if (values) ch.postMessage({ type: 'give', id: m.id, values, lastActive } satisfies Msg);
    } else if (m.type === 'logout') {
      const mine = userIdOf(getSessionItem('waylo_user'));
      if (mine !== null && mine === m.userId) { markSignedOut(); on.logout(); }
    } else if (m.type === 'tokens') {
      // exactly this session: the pair replaces the refresh token this tab holds, nobody else's
      if (m.oldRefresh && getSessionItem('waylo_refresh') === m.oldRefresh) {
        setSessionItem('waylo_token', m.token);
        setSessionItem('waylo_refresh', m.refresh);
        on.tokens?.(m.token);
      }
    }
  };
  const active = () => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') markActive(); };
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', active);
    document.addEventListener('visibilitychange', active);
  }
  return () => {
    ch.close();
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', active);
      document.removeEventListener('visibilitychange', active);
    }
  };
}

/** Sign-out of `userId`: other tabs of the same user follow. */
export const announceLogout = (userId: string | null): void => { if (userId) post({ type: 'logout', userId }); };
/** New pair of the session whose refresh token was `oldRefresh`. */
export const announceTokens = (oldRefresh: string, token: string, refresh: string): void => post({ type: 'tokens', oldRefresh, token, refresh });

/**
 * Runs a refresh under the browser-wide lock "waylo-refresh". `before` is the refresh token the caller saw; when this
 * tab's own refresh token changed while waiting (a tab of the same session refreshed and sent the pair), the refresh
 * is skipped and counts as done. Another account's refresh never changes this tab's token, so it never counts.
 */
export async function withRefreshLock(before: string | null, refresh: () => Promise<boolean>): Promise<boolean> {
  const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (!locks) return refresh();
  return locks.request('waylo-refresh', async () => {
    const now = getSessionItem('waylo_refresh');
    if (now && before && now !== before) return true;
    const ok = await refresh();
    // give the "tokens" message a head start over the next waiter of the lock
    if (ok) await new Promise(r => setTimeout(r, 60));
    return ok;
  });
}

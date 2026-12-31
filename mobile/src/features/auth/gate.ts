import type { Href } from 'expo-router';

/** Auth gate rules. Pure, so they can be unit tested without the router. */

const LOGIN_REQUIRED_PREFIXES = ['/orders', '/profile', '/cart', '/order', '/quote', '/reviews', '/notifications', '/settings', '/support', '/licence', '/price-alerts', '/travellers'];

/** Paths that need an account. Catalog browsing (hotels, flights, cars, bus, hotel and flight detail) is open to guests. */
export function needsLogin(path: string | null | undefined): boolean {
  if (!path) return false;
  const p = path.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  return LOGIN_REQUIRED_PREFIXES.some((x) => p === x || p.startsWith(`${x}/`))
    || p.startsWith('/kurumsal/'); // the group request page is open, the own requests need an account
}

export type GateDecision = 'wait' | 'login' | 'allow';

/**
 * While the stored session is being restored the gate must wait (never send the visitor to login).
 * Afterwards: a signed-in user is always allowed, a guest only on open paths.
 */
export function gateDecision(state: { loading: boolean; signedIn: boolean }, path: string | null | undefined): GateDecision {
  if (state.loading) return 'wait';
  if (state.signedIn) return 'allow';
  return needsLogin(path) ? 'login' : 'allow';
}

/** Where to return after login, set when a guest taps something that needs an account. */
let returnTo: string | null = null;
export const setReturnTo = (path: string | null) => { returnTo = path && path.startsWith('/') && !path.startsWith('//') ? path : null; };
export const peekReturnTo = (): string | null => returnTo;
export function takeReturnTo(): string | null { const p = returnTo; returnTo = null; return p; }

export type LoginExit = { kind: 'dismissAll' } | { kind: 'replace'; href: '/hotels' };

/**
 * How the login screen leaves the stack after the credentials are accepted (decided once, before the user is
 * published). Auth screens are always pushed on top of the catalog, so popping to the stack's first entry returns
 * to the one existing (tabs) navigator. A cold-opened login (nothing below it) is replaced by the catalog instead.
 * Either way no auth screen is focused when the guard flips, so expo-router never adds a second (tabs) entry.
 * The saved return target / pending order link is opened afterwards by the tabs layout.
 */
export function loginExit(canGoBack: boolean): LoginExit {
  return canGoBack ? { kind: 'dismissAll' } : { kind: 'replace', href: '/hotels' };
}

/** Paths of the (tabs) screens (Tabs.Screen names in (tabs)/_layout.tsx) plus the root index. */
export const TAB_PATHS: readonly string[] = ['/', '/plan', '/hotels', '/flights', '/cars', '/bus', '/orders', '/cart', '/profile'];

/**
 * Whether the saved login return target should still be pushed when its timer fires. Skip when there is no target,
 * when the user already moved on to a stacked screen (a push would add a second (tabs) navigator), or when the
 * target is exactly the tab already shown (no query to carry). Otherwise push.
 */
export function returnStep(back: string | null, currentPath: string): 'skip' | 'push' {
  if (!back) return 'skip';
  const cur = currentPath.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (!TAB_PATHS.includes(cur)) return 'skip';
  return back === cur || back === currentPath ? 'skip' : 'push';
}

/**
 * Where logout leaves the screen before the user is cleared. A protected screen (profile tab) must be left for the
 * planner tab first: otherwise the guard flips while it is focused and the tab navigator falls back to the
 * last guest tab (bus). A screen guests may see already stays.
 */
export function logoutExit(currentPath: string | null | undefined): 'stay' | 'home' {
  return needsLogin(currentPath) ? 'home' : 'stay';
}

/** The router calls leaveForPlanner needs (a subset of expo-router's router). */
export type LeaveRouter = { canDismiss: () => boolean; dismissAll: () => void; navigate: (href: Href) => void };

/**
 * Leaves a protected screen for the planner tab of the EXISTING tab navigator. Stack screens above the tabs
 * (settings) are dismissed first, then a tab switch is made. Never navigates to '/': that is a root stack screen
 * which redirects, and would push a second (tabs) navigator.
 */
export function leaveForPlanner(router: LeaveRouter): void {
  if (router.canDismiss()) router.dismissAll();
  router.navigate('/(tabs)/plan' as Href);
}

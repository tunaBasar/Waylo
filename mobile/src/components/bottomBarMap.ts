/** D103 bottom bar: Ana Sayfa, Keşfet, Seyahatlerim, Favoriler, Hesap (PHOTO-LED-DESIGN-CONTRACT 2.1). */
export type BarItem = 'home' | 'explore' | 'trips' | 'favourites' | 'profile';
/** The five search tab routes (flights, bus, cars stay routes, opened from the home product buttons). */
export const SEARCH_ROUTES = ['plan', 'hotels', 'flights', 'cars', 'bus'] as const;
export type SearchRoute = (typeof SEARCH_ROUTES)[number];

export const isSearchRoute = (name: string): name is SearchRoute => (SEARCH_ROUTES as readonly string[]).includes(name);

/** Tab route each bar item opens. */
export const BAR_TAB_ROUTE: Record<BarItem, string> = {
  home: 'plan', explore: 'hotels', trips: 'orders', favourites: 'favourites', profile: 'profile',
};

/**
 * Which bar item is active for a tab route name. Keşfet is the hotel list; the home product screens (flights, bus,
 * cars) and the hidden cart tab count as Ana Sayfa, where they are opened from.
 */
export function barItemForRoute(name: string): BarItem | null {
  if (name === 'hotels') return 'explore';
  if (name === 'plan' || name === 'flights' || name === 'cars' || name === 'bus' || name === 'cart') return 'home';
  if (name === 'orders') return 'trips';
  if (name === 'favourites') return 'favourites';
  if (name === 'profile') return 'profile';
  return null;
}

/** Landing search tab: the planner (Ana Sayfa). */
export const DEFAULT_SEARCH_ROUTE: SearchRoute = 'plan';

/**
 * What a bar press does: another tab opens; the active tab showing a deeper screen of its own stack (an order detail
 * /orders/<id> inside Seyahatlerim) goes back to its first screen, as on iOS and Android; the active tab at its first
 * screen stays.
 */
export function barPressAction(focused: boolean, pathname: string, tabRoot: string): 'open' | 'popToTop' | 'none' {
  if (!focused) return 'open';
  return pathname.startsWith(`${tabRoot}/`) ? 'popToTop' : 'none';
}

/** Last search tab to remember when the bar mounts: the current route if it is a search tab, else the planner. */
export const initialLastSearch = (current: string): SearchRoute => (isSearchRoute(current) ? current : DEFAULT_SEARCH_ROUTE);

/** Route a "back to search" action opens: the current search tab stays, otherwise the last used search tab. */
export const searchTarget = (current: string, lastSearch: SearchRoute): SearchRoute => (isSearchRoute(current) ? current : lastSearch);

/**
 * Font size of the five tab labels: the longest one ("Seyahatlerim", 12 letters) must fit its fifth of the bar without
 * cutting, active (bolder) or not, at 360 and 412 px. adjustsFontSizeToFit does nothing on the web build.
 */
export function barLabelSize(barWidth: number): number {
  const item = Math.max(0, barWidth) / 5;
  return Math.max(10, Math.min(13, Math.floor((item / (12 * 0.6)) * 10) / 10));
}

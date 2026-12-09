export type BarItem = 'search' | 'cart' | 'orders' | 'profile';
/** 'plan' (the guided planner, the landing tab) is covered by the 'Arama' item, it has no item of its own. */
export const SEARCH_ROUTES = ['plan', 'hotels', 'flights', 'cars', 'bus'] as const;
export type SearchRoute = (typeof SEARCH_ROUTES)[number];

export const isSearchRoute = (name: string): name is SearchRoute => (SEARCH_ROUTES as readonly string[]).includes(name);

/** Which of the four bar items is active for a tab route name (cart is a hidden tab). */
export function barItemForRoute(name: string): BarItem | null {
  if (isSearchRoute(name)) return 'search';
  if (name === 'orders') return 'orders';
  if (name === 'cart') return 'cart';
  if (name === 'profile') return 'profile';
  return null;
}

/** 'Arama' target before any search tab was visited: the planner, the landing screen. */
export const DEFAULT_SEARCH_ROUTE: SearchRoute = 'plan';

/** Last search tab to remember when the bar mounts: the current route if it is a search tab, else the planner. */
export const initialLastSearch = (current: string): SearchRoute => (isSearchRoute(current) ? current : DEFAULT_SEARCH_ROUTE);

/** Route the 'Arama' item opens: the current search tab stays, otherwise the last used search tab. */
export const searchTarget = (current: string, lastSearch: SearchRoute): SearchRoute => (isSearchRoute(current) ? current : lastSearch);

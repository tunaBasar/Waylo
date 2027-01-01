/**
 * y6 (D129/D133): open guest requests of a hotel organisation, counted at the menu entry "Gelenler", on the start page
 * and in the list itself. Pure helpers plus the event that makes every counter reload after an answer.
 */
import type { SpecialRequestView } from './special-requests';

/** Fired after a request was answered, so the menu badge and the start page count again. */
export const SPECIAL_ANSWERED_EVENT = 'waylo:special-request-answered';

export function openHotelRequests(rows: readonly SpecialRequestView[]): SpecialRequestView[] {
  return rows.filter(r => r.status === 'OPEN' && r.vertical === 'HOTEL')
    .sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));
}

/** "1 misafir isteği yanıt bekliyor", null when none waits. */
export function openRequestsText(n: number): string | null {
  return n > 0 ? `${n} misafir isteği yanıt bekliyor` : null;
}

/** Puts the count on the menu entry "Gelenler"; the same list when nothing waits. */
export function withArrivalsBadge<T extends { href: string; badge?: number }>(count: number, nav: T[]): T[] {
  return count > 0 ? nav.map(i => (i.href === '/partner/arrivals' ? { ...i, badge: count } : i)) : nav;
}

/** Open requests whose stay does not start on the shown day: the list "Yanıt bekleyenler" under the rows. */
export function openRequestsElsewhere(open: readonly SpecialRequestView[], shownItemIds: ReadonlySet<string>): SpecialRequestView[] {
  return open.filter(r => !shownItemIds.has(r.orderItemId));
}

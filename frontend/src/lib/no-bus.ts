/** Dead end of a bus search (UX-FIXES-CONTRACT 9): the screen offers the other modes for the same route and dates. */

export const NO_BUS_TEXT = 'Bu tarihte otobüs yok. Uçak ya da araç kiralama seçeneklerine bakın.';
/** Contract D108 (TRIP-CONTEXT-CONTRACT 5): the strip has no priced day at all / other days have trips. */
export const NO_BUS_ROUTE_TEXT = 'Bu güzergahta otobüs seferi bulunmuyor. Uçak ya da araç kiralama seçeneklerine bakın.';
export const NO_BUS_DATE_TEXT = 'Bu tarihte otobüs yok.';

/** Text of the empty bus result for the decision of trip-context.ts busEmptyDecision. */
export function noBusText(kind: 'route' | 'date' | 'unknown'): string {
  return kind === 'route' ? NO_BUS_ROUTE_TEXT : kind === 'date' ? NO_BUS_DATE_TEXT : NO_BUS_TEXT;
}
export const NO_BUS_CITY_TEXT = 'Bu şehre otobüs seferi yok. Uçak ya da araç kiralama seçeneklerine bakın.';
/** D139 (y5, Samsun, Erzurum): a typed city that no served stop matches. */
export const NO_BUS_FROM_CITY_TEXT = '{city} için Waylo\'da henüz sefer satan otobüs firması yok. Uçak ya da araç kiralama seçeneklerine bakın.';

/** Links of the alternatives: flights carry the route and date (the flight page reads from, to, date, adults), cars have no route. */
export function noBusLinks(from: string, to: string, date: string, adults?: number): { flights: string; cars: string } {
  const q = new URLSearchParams({ from, to, date, ...(adults ? { adults: String(adults) } : {}) }).toString();
  return { flights: `/flights?${q}`, cars: '/vehicles' };
}

/** True when the loaded low-fare strip has no priced trip on `date`. Unknown (not loaded or empty list) is never "no bus". */
export function noBusOnDate(days: { date: string; minPrice: number | null }[] | null | undefined, date: string): boolean {
  if (!days || days.length === 0) return false;
  return !days.some(d => d.date === date && d.minPrice !== null);
}

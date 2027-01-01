import { api, type Branch, type CarOffer, type CarUnavailable } from '@/api';

/** One offer of GET /api/car-offers/city: pickup and return at the offer's own branch (section 26). */
export interface CityCarOffer extends CarOffer {
  organizationId?: string;
  branchName: string;
  branchAddress?: string;
  companyName: string;
}

type PlaceQuery = { pickupBranchId: string; returnBranchId: string; pickupIds?: string[]; returnIds?: string[]; pickupAt: string; returnAt: string; driverAge: number };

/** Same query as the web's placeQuery: the ids repeat, one each = the old call. */
export function placeQuery(p: PlaceQuery): string {
  const qs = new URLSearchParams();
  for (const id of (p.pickupIds?.length ? p.pickupIds : [p.pickupBranchId]).slice(0, 10)) qs.append('pickupBranchId', id);
  for (const id of (p.returnIds?.length ? p.returnIds : [p.returnBranchId]).slice(0, 10)) qs.append('returnBranchId', id);
  qs.set('pickupAt', p.pickupAt);
  qs.set('returnAt', p.returnAt);
  qs.set('driverAge', String(p.driverAge));
  return qs.toString();
}

/** i6-2: one line per place (same city, same name after folding case and spaces), with the number of companies. */
export interface CarPlace { key: string; label: string; ids: string[]; companies: number }

export function carPlaces<B extends { id: string; name: string; city: string; organizationId?: string | null }>(branches: readonly B[], label: (b: B) => string): CarPlace[] {
  const fold = (s: string) => s.toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
  const map = new Map<string, { label: string; ids: string[]; orgs: Set<string> }>();
  for (const b of branches) {
    const key = `${fold(b.city ?? '')}|${fold(b.name)}`;
    const e = map.get(key) ?? { label: label(b), ids: [], orgs: new Set<string>() };
    e.ids.push(b.id);
    e.orgs.add(b.organizationId ?? b.id);
    map.set(key, e);
  }
  return [...map.entries()].map(([key, e]) => ({ key, label: e.label, ids: e.ids.slice(0, 10), companies: e.orgs.size }));
}

export const placeOf = (places: readonly CarPlace[], id: string): CarPlace | null => places.find((p) => p.ids.includes(id)) ?? null;

export const carsApi = {
  /** Every company's offers in a city (pickupBranchId == returnBranchId on each item). */
  cityOffers: (p: { city: string; pickupAt: string; returnAt: string; driverAge: number }) =>
    api.get<CityCarOffer[]>(`/api/car-offers/city?${new URLSearchParams({ ...p, driverAge: String(p.driverAge) }).toString()}`),
  branches: (city?: string) => api.get<Branch[]>(`/api/car-branches${city ? `?city=${encodeURIComponent(city)}` : ''}`),
  /** D120: one public branch by id (booking document); 404 when the list would not show it. */
  branch: (id: string) => api.get<Branch>(`/api/car-branches/${encodeURIComponent(id)}`),
  /** i6: where a car picked up here can be returned (one-way routes of the company, with the fee) */
  returns: (id: string) => api.get<import('@/features/cars/returns').ReturnOptions>(`/api/car-branches/${encodeURIComponent(id)}/returns`),
  /** D125: the customer's rental, for its price lines (booking document). */
  rental: (id: string) => api.get<{ dailyRate: number; priceLines?: { days: number; dailyRate: number }[] | null }>(`/api/rentals/${encodeURIComponent(id)}`),
  /** i6-2: pickupIds/returnIds = every desk of the place (several companies, at most 10); the server pairs them. */
  offers: (p: PlaceQuery) => api.get<CarOffer[]>(`/api/car-offers?${placeQuery(p)}`),
  /** Categories not offered for the same search (reason + nearest free dates). An extra: failures give an empty list. */
  unavailable: (p: PlaceQuery) =>
    api.get<CarUnavailable[]>(`/api/car-offers/unavailable?${placeQuery(p)}`)
      .catch(() => [] as CarUnavailable[]),
};

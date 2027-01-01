import { api, type Branch, type CarOffer, type CarUnavailable } from '@/api';

/** One offer of GET /api/car-offers/city: pickup and return at the offer's own branch (section 26). */
export interface CityCarOffer extends CarOffer {
  organizationId?: string;
  branchName: string;
  branchAddress?: string;
  companyName: string;
}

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
  offers: (p: { pickupBranchId: string; returnBranchId: string; pickupAt: string; returnAt: string; driverAge: number }) =>
    api.get<CarOffer[]>(`/api/car-offers?${new URLSearchParams({ ...p, driverAge: String(p.driverAge) }).toString()}`),
  /** Categories not offered for the same search (reason + nearest free dates). An extra: failures give an empty list. */
  unavailable: (p: { pickupBranchId: string; returnBranchId: string; pickupAt: string; returnAt: string; driverAge: number }) =>
    api.get<CarUnavailable[]>(`/api/car-offers/unavailable?${new URLSearchParams({ ...p, driverAge: String(p.driverAge) }).toString()}`)
      .catch(() => [] as CarUnavailable[]),
};

import { api, type Branch, type CarOffer, type CarUnavailable } from '@/api';

export const carsApi = {
  branches: (city?: string) => api.get<Branch[]>(`/api/car-branches${city ? `?city=${encodeURIComponent(city)}` : ''}`),
  offers: (p: { pickupBranchId: string; returnBranchId: string; pickupAt: string; returnAt: string; driverAge: number }) =>
    api.get<CarOffer[]>(`/api/car-offers?${new URLSearchParams({ ...p, driverAge: String(p.driverAge) }).toString()}`),
  /** Categories not offered for the same search (reason + nearest free dates). An extra: failures give an empty list. */
  unavailable: (p: { pickupBranchId: string; returnBranchId: string; pickupAt: string; returnAt: string; driverAge: number }) =>
    api.get<CarUnavailable[]>(`/api/car-offers/unavailable?${new URLSearchParams({ ...p, driverAge: String(p.driverAge) }).toString()}`)
      .catch(() => [] as CarUnavailable[]),
};

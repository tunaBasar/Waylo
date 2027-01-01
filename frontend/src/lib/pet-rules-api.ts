/** API calls of the pet rules (the app keeps its own in mobile/src/features/pets/api.ts, its client unwraps data); the pure part is ./pet-rules.ts. */
import { api } from './api';
import type { HotelPetRule } from './pet-rules';

export const petRulesApi = {
  hotel: (hotelId: string) => api.get<HotelPetRule>(`/api/hotels/${encodeURIComponent(hotelId)}/pet-rule`).then(r => r.data ?? null),
  saveHotel: (hotelId: string, rule: HotelPetRule) => api.put<HotelPetRule>(`/api/hotels/${encodeURIComponent(hotelId)}/pet-rule`, rule),
  bus: (orgId: string) => api.get<{ petRule: string | null }>(`/api/bus-trips/pet-rule?organizationId=${encodeURIComponent(orgId)}`).then(r => r.data?.petRule ?? null),
  car: (orgId: string) => api.get<{ petRule: string | null }>(`/api/car-offers/pet-rule?organizationId=${encodeURIComponent(orgId)}`).then(r => r.data?.petRule ?? null),
  carPartner: (orgId: string) => api.get<{ petRule: string | null }>(`/api/partner/organizations/${encodeURIComponent(orgId)}/car-pet-rule`).then(r => r.data?.petRule ?? null),
  saveCar: (orgId: string, petRule: string) => api.put(`/api/partner/organizations/${encodeURIComponent(orgId)}/car-pet-rule`, { petRule }),
};

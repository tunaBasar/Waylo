import { api } from '@/api';
import type { HotelPetRule } from './petRules';

const e = encodeURIComponent;

/** D143: same calls as the web's petRulesApi, customer side only. */
export const petRulesApi = {
  hotel: (hotelId: string) => api.get<HotelPetRule | null>(`/api/hotels/${e(hotelId)}/pet-rule`),
  bus: (orgId: string) => api.get<{ petRule: string | null }>(`/api/bus-trips/pet-rule?organizationId=${e(orgId)}`).then((r) => r?.petRule ?? null),
  car: (orgId: string) => api.get<{ petRule: string | null }>(`/api/car-offers/pet-rule?organizationId=${e(orgId)}`).then((r) => r?.petRule ?? null),
};

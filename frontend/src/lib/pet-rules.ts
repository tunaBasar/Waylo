/**
 * D143 pets (notes/feedback/2027-01-01/z7-kopekli.md). The hotel states kilos, animals, a fee per night paid at the
 * hotel (never part of our price) and rooms; an empty field says "Kuralı otele sorun". Bus and car companies have one
 * text, shown before buying, nothing when empty. A guide dog is not a pet (law, no fee) and none of this applies to it.
 * Twin: mobile/src/features/pets/petRules.ts (generated from this file without the api part).
 */
import { api } from './api';

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (m, k: string) => (values && k in values ? String(values[k]) : m));

export interface HotelPetRule { maxKg: number | null; kinds: string | null; feePerNight: number | null; rooms: string | null; updatedAt?: string | null }

/** Sentence the special request gets from "Kuralı otele sorun" and the quick choice. */
export const PET_REQUEST_SENTENCE = 'Evcil hayvanla geliyorum: tür, kilo.';
export const ASK_HOTEL = 'Kuralı otele sorun';

const money = (n: number) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(n);

/** Lines of the rule that the hotel stated, in a fixed order. Empty when it stated nothing. */
export function hotelPetLines(r: HotelPetRule | null | undefined, t: TFn = trT): string[] {
  if (!r) return [];
  const out: string[] = [];
  if (r.kinds) out.push(t('Kabul edilen: {kinds}', { kinds: r.kinds }));
  if (r.maxKg != null) out.push(t('En fazla {kg} kg', { kg: r.maxKg }));
  if (r.feePerNight != null) out.push(r.feePerNight === 0 ? t('Evcil hayvan için ücret alınmaz.')
    : t('Gecelik ₺{amount}, otelde ödenir, fiyatımıza dahil değildir.', { amount: money(r.feePerNight) }));
  if (r.rooms) out.push(t('Odalar: {rooms}', { rooms: r.rooms }));
  return out;
}

/** True when a field the guest needs (kilos, animals, fee) is missing: then "Kuralı otele sorun" is shown. */
export function petRuleIncomplete(r: HotelPetRule | null | undefined): boolean {
  return !r || r.maxKg == null || !r.kinds || r.feePerNight == null;
}

/** Appends the pet sentence once to a special request text. */
export function withPetSentence(text: string, t: TFn = trT): string {
  const s = t(PET_REQUEST_SENTENCE);
  if (text.includes(s)) return text;
  return text.trim() ? `${text.trim()} ${s}` : s;
}

/** Bus or car company: the stated text or null (nothing invented). */
export function companyPetLine(rule: string | null | undefined, t: TFn = trT): string | null {
  const r = rule?.trim();
  return r ? t('Evcil hayvan kuralı: {rule}', { rule: r }) : null;
}

export const petRulesApi = {
  hotel: (hotelId: string) => api.get<HotelPetRule>(`/api/hotels/${encodeURIComponent(hotelId)}/pet-rule`).then(r => r.data ?? null),
  saveHotel: (hotelId: string, rule: HotelPetRule) => api.put<HotelPetRule>(`/api/hotels/${encodeURIComponent(hotelId)}/pet-rule`, rule),
  bus: (orgId: string) => api.get<{ petRule: string | null }>(`/api/bus-trips/pet-rule?organizationId=${encodeURIComponent(orgId)}`).then(r => r.data?.petRule ?? null),
  car: (orgId: string) => api.get<{ petRule: string | null }>(`/api/car-offers/pet-rule?organizationId=${encodeURIComponent(orgId)}`).then(r => r.data?.petRule ?? null),
  carPartner: (orgId: string) => api.get<{ petRule: string | null }>(`/api/partner/organizations/${encodeURIComponent(orgId)}/car-pet-rule`).then(r => r.data?.petRule ?? null),
  saveCar: (orgId: string, petRule: string) => api.put(`/api/partner/organizations/${encodeURIComponent(orgId)}/car-pet-rule`, { petRule }),
};

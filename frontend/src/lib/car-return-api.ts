/** DECISIONS-3112 section 1: transport of the car return screens (partner, customer, operations). */
import { api } from './api';
import type { CarMoney, ReturnCharge, ReturnCondition, ReturnDetail, RentalState } from './car-return';

const enc = encodeURIComponent;

export interface ReturnRequest {
  returnedAt: string;
  pickupOdometer?: number | null;
  returnOdometer?: number | null;
  pickupFuel?: number | null;
  returnFuel?: number | null;
  condition: ReturnCondition;
  note?: string | null;
  charges: ReturnCharge[];
  photoIds: string[];
  reason?: string | null;
}

export interface ReturnPhoto { id: string; fileName: string; contentType: string; sizeBytes: number }

export interface OverdueRental {
  rentalId: string;
  organizationId: string;
  organizationName: string | null;
  pickupAt: string;
  returnAt: string;
  pickedUpAt: string | null;
  remindersSent: number;
}

const partner = (orgId: string) => `/api/partner/organizations/${enc(orgId)}`;

export const carReturnApi = {
  states: (orgId: string) => api.get<RentalState[]>(`${partner(orgId)}/rental-states`),
  money: (orgId: string) => api.get<CarMoney[]>(`${partner(orgId)}/car-money`),
  pickupValues: (orgId: string, rentalId: string, body: { odometer: number | null; fuel: number | null }) =>
    api.post<unknown>(`${partner(orgId)}/rentals/${enc(rentalId)}/pickup-values`, body),
  detail: (orgId: string, rentalId: string) => api.get<ReturnDetail>(`${partner(orgId)}/rentals/${enc(rentalId)}/return`),
  record: (orgId: string, rentalId: string, body: ReturnRequest) =>
    api.post<ReturnDetail>(`${partner(orgId)}/rentals/${enc(rentalId)}/return`, body),
  uploadPhoto: (orgId: string, rentalId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.postForm<ReturnPhoto>(`${partner(orgId)}/rentals/${enc(rentalId)}/return/photos`, fd);
  },
  photo: (orgId: string, rentalId: string, photoId: string) =>
    api.getBlob(`${partner(orgId)}/rentals/${enc(rentalId)}/return/photos/${enc(photoId)}`),
  /** Car return lane 2 A: a photo at the handover (read through `photo` like the return photos). */
  uploadPickupPhoto: (orgId: string, rentalId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.postForm<ReturnPhoto>(`${partner(orgId)}/rentals/${enc(rentalId)}/pickup/photos`, fd);
  },

  // customer
  customerDetail: (rentalId: string) => api.get<ReturnDetail>(`/api/rentals/${enc(rentalId)}/return`),
  customerPhoto: (rentalId: string, photoId: string) => api.getBlob(`/api/rentals/${enc(rentalId)}/return/photos/${enc(photoId)}`),
  orderCars: (orderId: string) => api.get<CarMoney[]>(`/api/orders/${enc(orderId)}/car-returns`),

  // operations
  overdue: () => api.get<OverdueRental[]>('/api/admin/car-rentals/return-overdue'),
  adminDetail: (rentalId: string) => api.get<ReturnDetail>(`/api/admin/car-rentals/${enc(rentalId)}/return`),
  adminRecord: (rentalId: string, body: ReturnRequest) =>
    api.post<ReturnDetail>(`/api/admin/car-rentals/${enc(rentalId)}/return`, body),
};

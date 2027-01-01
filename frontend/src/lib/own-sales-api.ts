/** Network calls for rooms the hotel sold itself (D123 4.1). Pure helpers live in own-sales.ts. */
import { api } from './api';
import type { OwnSale } from './own-sales';

const enc = encodeURIComponent;

export const ownSalesApi = {
  list: (hotelId: string, from: string, to: string) =>
    api.get<OwnSale[]>(`/api/hotels/${enc(hotelId)}/own-sales?from=${enc(from)}&to=${enc(to)}`),
  create: (hotelId: string, body: { roomTypeId: string; checkIn: string; checkOut: string; rooms: number; guestName?: string; note?: string;
    guestPhone?: string; persons?: number; source?: string }) =>
    api.post<OwnSale>(`/api/hotels/${enc(hotelId)}/own-sales`, body),
  /** D133: guest details only; dates, room type and rooms stay. */
  update: (hotelId: string, saleId: string, body: { guestName?: string | null; note?: string | null; guestPhone?: string | null;
    persons?: number | null; source?: string | null }) =>
    api.put<OwnSale>(`/api/hotels/${enc(hotelId)}/own-sales/${enc(saleId)}`, body),
  cancel: (hotelId: string, saleId: string) =>
    api.post<OwnSale>(`/api/hotels/${enc(hotelId)}/own-sales/${enc(saleId)}/cancel`, {}),
};

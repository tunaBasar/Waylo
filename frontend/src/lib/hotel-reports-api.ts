/** Network calls of "Raporlar" (D123 4.3). Pure helpers live in hotel-reports.ts. */
import { api } from './api';
import type { MonthReport } from './hotel-reports';
import type { HotelEarnings } from './hotel-earnings';

const enc = encodeURIComponent;
const q = (month: string, hotelId?: string) => `?month=${enc(month)}${hotelId ? `&hotelId=${enc(hotelId)}` : ''}`;

export const hotelReportsApi = {
  month: (orgId: string, month: string, hotelId?: string) =>
    api.get<MonthReport>(`/api/partner/organizations/${enc(orgId)}/hotel-reports${q(month, hotelId)}`),
  csv: (orgId: string, month: string, hotelId?: string) =>
    api.getBlob(`/api/partner/organizations/${enc(orgId)}/hotel-reports/csv${q(month, hotelId)}`),
  /** D150 "Otel otel" (payment-service): money of the month per hotel, scoped to the caller's hotels. */
  byHotel: (orgId: string, month: string) =>
    api.get<HotelEarnings>(`/api/partner/organizations/${enc(orgId)}/earnings/by-hotel?month=${enc(month)}`),
  byHotelCsv: (orgId: string, month: string) =>
    api.getBlob(`/api/partner/organizations/${enc(orgId)}/earnings/by-hotel.csv?month=${enc(month)}`),
};

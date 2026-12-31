/** Network calls of "Raporlar" (D123 4.3). Pure helpers live in hotel-reports.ts. */
import { api } from './api';
import type { MonthReport } from './hotel-reports';

const enc = encodeURIComponent;
const q = (month: string, hotelId?: string) => `?month=${enc(month)}${hotelId ? `&hotelId=${enc(hotelId)}` : ''}`;

export const hotelReportsApi = {
  month: (orgId: string, month: string, hotelId?: string) =>
    api.get<MonthReport>(`/api/partner/organizations/${enc(orgId)}/hotel-reports${q(month, hotelId)}`),
  csv: (orgId: string, month: string, hotelId?: string) =>
    api.getBlob(`/api/partner/organizations/${enc(orgId)}/hotel-reports/csv${q(month, hotelId)}`),
};

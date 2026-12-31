/** Network calls of "Toplu fiyat" (D123 4.2). Pure helpers live in bulk-prices.ts. */
import { api } from './api';
import type { BulkPriceOperation, BulkPricePreview, BulkPriceRequest } from './bulk-prices';

const enc = encodeURIComponent;
const base = (orgId: string) => `/api/partner/organizations/${enc(orgId)}/hotel-bulk-prices`;

export const bulkPricesApi = {
  preview: (orgId: string, body: BulkPriceRequest) => api.post<BulkPricePreview>(`${base(orgId)}/preview`, body),
  apply: (orgId: string, body: BulkPriceRequest) => api.post<BulkPriceOperation>(base(orgId), body),
  list: (orgId: string) => api.get<BulkPriceOperation[]>(base(orgId)),
  undo: (orgId: string, operationId: string) => api.post<BulkPriceOperation>(`${base(orgId)}/${enc(operationId)}/undo`, {}),
};

import { api } from './api';
import { bulkBody, seasonBody, type BulkSeasonInput, type BulkSeasonResult, type RateSeason, type SeasonInput } from './car-seasons';

const enc = encodeURIComponent;
const base = (orgId: string) => `/api/partner/organizations/${enc(orgId)}/rates`;

/** D125: season prices of the partner's rates (same permission as the rates). */
export const carSeasonApi = {
  all: (orgId: string) => api.get<RateSeason[]>(`${base(orgId)}/seasons`),
  create: (orgId: string, rateId: string, f: SeasonInput) =>
    api.post<RateSeason>(`${base(orgId)}/${enc(rateId)}/seasons`, seasonBody(f)),
  update: (orgId: string, rateId: string, seasonId: string, f: SeasonInput) =>
    api.put<RateSeason>(`${base(orgId)}/${enc(rateId)}/seasons/${enc(seasonId)}`, seasonBody(f)),
  remove: (orgId: string, rateId: string, seasonId: string) =>
    api.del(`${base(orgId)}/${enc(rateId)}/seasons/${enc(seasonId)}`),
  bulk: (orgId: string, f: BulkSeasonInput, preview: boolean) =>
    api.post<BulkSeasonResult>(`${base(orgId)}/seasons/bulk`, bulkBody(f, preview)),
};

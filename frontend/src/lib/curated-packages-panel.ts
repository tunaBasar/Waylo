/**
 * D118 panels (contract sections 4.2, 4.3, 6): partner and admin calls with the shared curatedPackagePaths and the
 * existing api wrapper. Pure form helpers live in components/packages/panel/package-form.ts.
 */
import { api, ApiError } from './api';
import {
  curatedPackagePaths as P, packageErrorText,
  type CuratedPackageRequest, type ManagedCuratedPackage, type ManagedCuratedPackagePage,
  type PackageOwnerType, type PackageStatus,
} from './curated-packages';

export const partnerPackagesApi = {
  list: (orgId: string) => api.get<ManagedCuratedPackage[]>(P.partner(orgId)),
  get: (orgId: string, id: string) => api.get<ManagedCuratedPackage>(P.partnerOne(orgId, id)),
  create: (orgId: string, body: CuratedPackageRequest) => api.post<ManagedCuratedPackage>(P.partner(orgId), body),
  update: (orgId: string, id: string, body: CuratedPackageRequest) => api.put<ManagedCuratedPackage>(P.partnerOne(orgId, id), body),
  submit: (orgId: string, id: string) => api.post<ManagedCuratedPackage>(P.partnerAction(orgId, id, 'submit'), {}),
  withdraw: (orgId: string, id: string) => api.post<ManagedCuratedPackage>(P.partnerAction(orgId, id, 'withdraw'), {}),
  archive: (orgId: string, id: string) => api.del(P.partnerOne(orgId, id)),
};

export const adminPackagesApi = {
  list: (q: { status?: PackageStatus | null; ownerType?: PackageOwnerType | null; page?: number; size?: number }) =>
    api.get<ManagedCuratedPackagePage>(P.adminList(q)),
  get: (id: string) => api.get<ManagedCuratedPackage>(P.adminOne(id)),
  create: (body: CuratedPackageRequest) => api.post<ManagedCuratedPackage>(P.adminBase, body),
  update: (id: string, body: CuratedPackageRequest) => api.put<ManagedCuratedPackage>(P.adminOne(id), body),
  publish: (id: string) => api.post<ManagedCuratedPackage>(P.adminAction(id, 'publish'), {}),
  reject: (id: string, reason: string) => api.post<ManagedCuratedPackage>(P.adminAction(id, 'reject'), { reason }),
  unpublish: (id: string) => api.post<ManagedCuratedPackage>(P.adminAction(id, 'unpublish'), {}),
  archive: (id: string) => api.del(P.adminOne(id)),
};

/** Public lookups of the editor (same endpoints the planner uses). */
export interface PanelHotel { id: string; name: string; city: string; starRating: number | null; coverMediaId?: string | null; coverCredit?: string | null }
export interface PanelRoomType { id: string; name: string; status?: string }
const enc = encodeURIComponent;
export const packageLookupApi = {
  hotels: (city: string) => api.get<PanelHotel[]>(`/api/hotels/search?city=${enc(city.trim())}`),
  roomTypes: (hotelId: string) => api.get<PanelRoomType[]>(`/api/hotels/${enc(hotelId)}/room-types`),
  airports: (q: string) => api.get<Array<{ iataCode: string; name: string; city: string }>>(
    `/api/airports/search?q=${enc(q.trim().slice(0, 50))}&limit=20`),
  terminals: (q: string) => api.get<Array<{ city: string }>>(`/api/bus-terminals?q=${enc(q.trim())}&limit=50`),
  branches: (city: string) => api.get<Array<{ id: string; name: string; city: string }>>(`/api/car-branches?q=${enc(city.trim())}`),
};

/** Turkish text of a failed call: package codes first, then the server message, else the fallback. */
export function panelErrorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return 'Bu işlem için yetkiniz yok.';
    const details = err.body && typeof err.body.details === 'object' && err.body.details ? err.body.details as Record<string, unknown> : null;
    // PACKAGE_INVALID carries the field in details.field (ErrorResponse shape); a top-level field is accepted too.
    const raw = details?.field ?? err.body?.field;
    const field = typeof raw === 'string' ? raw : null;
    return packageErrorText(err.code, field) ?? (err.message || fallback);
  }
  return fallback;
}

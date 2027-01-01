import { api } from '@/api';
import { curatedPackagePaths, type CuratedPackage, type CuratedPackagePage } from './curatedPackages';

/** Public D118 reads (no token needed). */
export const packagesApi = {
  list: (q: { city?: string | null; dateFrom?: string | null; dateTo?: string | null; page?: number; size?: number } = {}) => api.get<CuratedPackagePage>(curatedPackagePaths.list(q)),
  get: (id: string) => api.get<CuratedPackage>(curatedPackagePaths.get(id)),
};

import { Platform } from 'react-native';
import { api, ApiError } from '@/api';
import type { DriverLicence, LicenceForm } from './rules';

export interface PickedPhoto { uri: string; type: 'image/jpeg' | 'image/png'; name: string }

async function filePart(p: PickedPhoto): Promise<Blob> {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(p.uri)).blob();
    return blob.type === p.type ? blob : new Blob([blob], { type: p.type });
  }
  // React Native FormData accepts a { uri, name, type } descriptor instead of a Blob.
  return { uri: p.uri, name: p.name, type: p.type } as unknown as Blob;
}

export const licenceApi = {
  /** Null when the user has not uploaded a licence (404 DRIVER_LICENCE_NOT_FOUND). */
  async get(): Promise<DriverLicence | null> {
    try { return await api.get<DriverLicence>('/api/driver-licence'); }
    catch (e) { if (e instanceof ApiError && (e.status === 404 || e.code === 'DRIVER_LICENCE_NOT_FOUND')) return null; throw e; }
  },
  async upload(f: LicenceForm, front: PickedPhoto, back: PickedPhoto, extra?: PickedPhoto | null): Promise<DriverLicence> {
    const form = new FormData();
    form.append('front', await filePart(front), front.name);
    form.append('back', await filePart(back), back.name);
    if (extra) form.append('extra', await filePart(extra), extra.name);
    form.append('country', (f.country ?? 'TR').toUpperCase());
    form.append('fullName', f.fullName.trim());
    form.append('licenceClass', f.licenceClass);
    form.append('birthDate', f.birthDate);
    form.append('issueDate', f.issueDate);
    form.append('expiryDate', f.expiryDate);
    return api.postForm<DriverLicence>('/api/driver-licence', form);
  },
  remove: () => api.del<void>('/api/driver-licence'),
};

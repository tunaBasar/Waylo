import { api } from '@/lib/api';

export type LicenceStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface DriverLicence {
  status: LicenceStatus;
  fullName: string;
  licenceClass: string;
  birthDate: string;
  issueDate: string;
  expiryDate: string;
  rejectReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface AdminDriverLicence {
  id: string;
  userId: string;
  fullName: string;
  licenceClass: string;
  birthDate: string;
  issueDate: string;
  expiryDate: string;
  status: LicenceStatus;
  rejectReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface LicenceForm { fullName: string; licenceClass: string; birthDate: string; issueDate: string; expiryDate: string }

export const LICENCE_PATH = '/profile#ehliyet';
export const LICENCE_KVKK_NOTE = 'Ehliyet fotograflariniz yalnizca arac kiralama dogrulamasi icin kullanilir.';

const LICENCE_CODES = [
  'DRIVER_LICENCE_REQUIRED', 'DRIVER_LICENCE_PENDING', 'DRIVER_LICENCE_REJECTED',
  'DRIVER_LICENCE_EXPIRED', 'DRIVER_LICENCE_CLASS', 'DRIVER_LICENCE_TOO_NEW', 'DRIVER_TOO_YOUNG',
];

export function isLicenceCode(code: string | null | undefined): boolean {
  return !!code && LICENCE_CODES.includes(code);
}

export function statusLabel(status: LicenceStatus): string {
  return status === 'APPROVED' ? 'Onaylandi' : status === 'REJECTED' ? 'Reddedildi' : 'Onay bekliyor';
}

function rejectedText(reason: string | null | undefined): string {
  const r = (reason ?? '').trim().replace(/[.\s]+$/, '');
  return r ? `Ehliyetiniz onaylanmadi: ${r}. Yeniden yukleyin.` : 'Ehliyetiniz onaylanmadi. Yeniden yukleyin.';
}

/** Order error code -> contract text (ASCII style), or null when it is not a licence error. TOO_YOUNG keeps the server text. */
export function licenceErrorMessage(code: string | null | undefined, serverMessage?: string | null): string | null {
  const msg = serverMessage ?? '';
  switch (code) {
    case 'DRIVER_LICENCE_REQUIRED': return 'Arac kiralamak icin onayli ehliyet gerekir. Ehliyetinizi yukleyin.';
    case 'DRIVER_LICENCE_PENDING': return 'Ehliyetiniz inceleniyor. Onaydan sonra arac kiralayabilirsiniz.';
    case 'DRIVER_LICENCE_REJECTED': {
      const m = msg.match(/onaylanmad[ıi]:\s*(.+?)\.?\s*(Yeniden y[üu]kleyin\.?)?$/i);
      return rejectedText(m ? m[1] : null);
    }
    case 'DRIVER_LICENCE_EXPIRED': return 'Ehliyetinizin gecerlilik tarihi donus tarihinden once bitiyor.';
    case 'DRIVER_LICENCE_CLASS': return 'Bu arac icin B sinifi ehliyet gerekir.';
    case 'DRIVER_LICENCE_TOO_NEW': {
      const n = msg.match(/(\d+)\s*y[ıi]ll[ıi]k/i)?.[1] ?? msg.match(/\d+/)?.[0];
      return n ? `Bu arac sinifi icin ehliyetiniz en az ${n} yillik olmali.` : (msg || 'Ehliyetiniz bu arac sinifi icin yeterince eski degil.');
    }
    case 'DRIVER_TOO_YOUNG': return msg || 'Sofor yas min gerekliligi karsilanmiyor.';
    default: return null;
  }
}

function parseIso(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}
const addYears = (d: Date, n: number) => new Date(d.getFullYear() + n, d.getMonth(), d.getDate());

/** Mirrors the backend rules: age >= 18 today, issue after the 18th birthday and not in the future, expiry after today and issue. */
export function validateLicenceForm(f: LicenceForm, today: Date = new Date()): string | null {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const name = f.fullName.trim();
  if (name.length < 3) return 'Ad soyadi ehliyetteki gibi girin.';
  if (name.length > 200) return 'Ad soyad en fazla 200 karakter olabilir.';
  if (f.licenceClass !== 'B' && f.licenceClass !== 'BE') return 'Ehliyet sinifi B veya BE olmali.';
  const birth = parseIso(f.birthDate), issue = parseIso(f.issueDate), expiry = parseIso(f.expiryDate);
  if (!birth || !issue || !expiry) return 'Gecerli tarihler girin.';
  if (addYears(birth, 18) > day) return 'Ehliyet yuklemek icin en az 18 yasinda olmalisiniz.';
  if (issue > day) return 'Verilis tarihi gelecekte olamaz.';
  if (issue < addYears(birth, 18)) return 'Verilis tarihi 18. dogum gununden sonra olmali.';
  if (expiry <= day) return 'Gecerlilik tarihi bugunden sonra olmali.';
  if (expiry <= issue) return 'Gecerlilik tarihi verilis tarihinden sonra olmali.';
  return null;
}

/** JPEG or PNG, by declared type or file name. */
export function isLicenceImage(file: { type?: string; name?: string } | null | undefined): boolean {
  if (!file) return false;
  const t = (file.type ?? '').toLowerCase();
  if (t === 'image/jpeg' || t === 'image/png') return true;
  return /\.(jpe?g|png)$/i.test(file.name ?? '');
}

export function validateLicenceFiles(front: { type?: string; name?: string } | null, back: { type?: string; name?: string } | null): string | null {
  if (!front) return 'Ehliyetin on yuz fotografini secin.';
  if (!back) return 'Ehliyetin arka yuz fotografini secin.';
  if (!isLicenceImage(front) || !isLicenceImage(back)) return 'Yalnizca JPEG veya PNG yukleyebilirsiniz.';
  return null;
}

/** Pending first, then newest first. Input untouched. */
export function sortLicencesForAdmin<T extends { status: string; createdAt: string }>(list: T[]): T[] {
  const rank = (s: string) => (s === 'PENDING' ? 0 : 1);
  return [...list].sort((a, b) => rank(a.status) - rank(b.status) || b.createdAt.localeCompare(a.createdAt));
}

export const driverLicenceApi = {
  /** Null when no licence is uploaded (404). */
  async get(): Promise<DriverLicence | null> {
    try { return (await api.get<DriverLicence>('/api/driver-licence')).data ?? null; }
    catch (e) { if ((e as { status?: number }).status === 404) return null; throw e; }
  },
  upload(f: LicenceForm, front: File, back: File) {
    const form = new FormData();
    form.append('front', front);
    form.append('back', back);
    form.append('fullName', f.fullName.trim());
    form.append('licenceClass', f.licenceClass);
    form.append('birthDate', f.birthDate);
    form.append('issueDate', f.issueDate);
    form.append('expiryDate', f.expiryDate);
    return api.postForm<DriverLicence>('/api/driver-licence', form);
  },
  remove: () => api.del('/api/driver-licence'),
  adminList: (status?: string) => api.get<AdminDriverLicence[]>(`/api/admin/driver-licences${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  adminFile: (id: string, side: 'front' | 'back') => api.getBlob(`/api/admin/driver-licences/${encodeURIComponent(id)}/files/${side}`),
  approve: (id: string) => api.post<unknown>(`/api/admin/driver-licences/${encodeURIComponent(id)}/approve`, {}),
  reject: (id: string, reason: string) => api.post<unknown>(`/api/admin/driver-licences/${encodeURIComponent(id)}/reject`, { reason }),
};

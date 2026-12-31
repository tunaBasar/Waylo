import { parseIsoDate } from '@/features/dates';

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
  /** DECISIONS-3112: ISO country (TR default), optional third image, rentals waiting for this licence. */
  country?: string;
  hasExtraFile?: boolean;
  waitingRentals?: number;
  nearestDeadline?: string | null;
}

export const LICENCE_CLASSES = ['B', 'BE'] as const;
export type LicenceClass = (typeof LICENCE_CLASSES)[number];

export const LICENCE_KVKK_NOTE = 'Ehliyet bilgileriniz (ad soyad, sınıf, tarihler, veren ülke) ve fotoğraflarınız (ön yüz, arka yüz, varsa tercüme veya uluslararası sürücü belgesi) yalnızca araç kiralama doğrulaması için kullanılır.';

export const LICENCE_CODES = [
  'DRIVER_LICENCE_REQUIRED', 'DRIVER_LICENCE_PENDING', 'DRIVER_LICENCE_REJECTED',
  'DRIVER_LICENCE_EXPIRED', 'DRIVER_LICENCE_CLASS', 'DRIVER_LICENCE_TOO_NEW', 'DRIVER_TOO_YOUNG',
] as const;

export function isLicenceCode(code: string | null | undefined): boolean {
  return !!code && (LICENCE_CODES as readonly string[]).includes(code);
}

export function statusLabel(status: LicenceStatus): string {
  return status === 'APPROVED' ? 'Onaylandı' : status === 'REJECTED' ? 'Reddedildi' : 'Onay bekliyor';
}

export function statusTone(status: LicenceStatus): 'success' | 'warning' | 'error' {
  return status === 'APPROVED' ? 'success' : status === 'REJECTED' ? 'error' : 'warning';
}

/** Profile row value: the status, or a nudge when nothing is uploaded (null licence). */
export function profileRowText(licence: DriverLicence | null): string {
  return licence ? statusLabel(licence.status) : 'Yüklenmedi';
}

/** Cars tab pre-check note. Null when the licence is approved (nothing to say). `loaded` false = still unknown. */
export function precheckText(licence: DriverLicence | null, loaded: boolean): string | null {
  if (!loaded) return null;
  if (!licence) return 'Araç kiralamak için onaylı ehliyet gerekir. Ehliyetinizi yükleyin.';
  if (licence.status === 'PENDING') return 'Ehliyetiniz inceleniyor. Onaydan sonra araç kiralayabilirsiniz.';
  if (licence.status === 'REJECTED') return rejectedText(licence.rejectReason);
  return null;
}

function rejectedText(reason: string | null | undefined): string {
  const r = (reason ?? '').trim().replace(/[.\s]+$/, '');
  return r ? `Ehliyetiniz onaylanmadı: ${r}. Yeniden yükleyin.` : 'Ehliyetiniz onaylanmadı. Yeniden yükleyin.';
}

/** Order-creation error -> contract text, or null when the error is not a licence error. TOO_YOUNG keeps the server text. */
export function licenceErrorText(err: { code?: string | null; message?: string }): string | null {
  const msg = err.message ?? '';
  switch (err.code) {
    case 'DRIVER_LICENCE_REQUIRED': return 'Araç kiralamak için onaylı ehliyet gerekir. Ehliyetinizi yükleyin.';
    case 'DRIVER_LICENCE_PENDING': return 'Teslime 24 saatten az kaldı. Ehliyetiniz onaylanmadan bu araç ayrılamaz.';
    case 'DRIVER_LICENCE_REJECTED': {
      // The server message may already carry the full text; take the reason after the colon when present.
      const m = msg.match(/onaylanmad[ıi]:\s*(.+?)\.?\s*(Yeniden y[üu]kleyin\.?)?$/i);
      return rejectedText(m ? m[1] : null);
    }
    case 'DRIVER_LICENCE_EXPIRED': return 'Ehliyetinizin geçerlilik tarihi dönüş tarihinden önce bitiyor.';
    case 'DRIVER_LICENCE_CLASS': return 'Bu araç için B sınıfı ehliyet gerekir.';
    case 'DRIVER_LICENCE_TOO_NEW': {
      const n = msg.match(/(\d+)\s*y[ıi]ll[ıi]k/i)?.[1] ?? msg.match(/\d+/)?.[0];
      return n ? `Bu araç sınıfı için ehliyetiniz en az ${n} yıllık olmalı.` : (msg || 'Ehliyetiniz bu araç sınıfı için yeterince eski değil.');
    }
    case 'DRIVER_TOO_YOUNG': return msg || 'Sürücü yaşı bu araç için yetersiz.';
    default: return null;
  }
}

const MIN_AGE = 18;

function addYears(d: Date, n: number): Date {
  return new Date(d.getFullYear() + n, d.getMonth(), d.getDate());
}

export interface LicenceForm { fullName: string; licenceClass: string; birthDate: string; issueDate: string; expiryDate: string; country?: string }

/** Mirrors the backend rules (age >= 18 today, issue after the 18th birthday and not in the future, expiry after today and after issue). */
export function validateLicenceForm(f: LicenceForm, today: Date = new Date()): string | null {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // DECISIONS-3112 2.5: a foreign licence may be "Diğer" and has no "issued after the 18th birthday" rule
  const foreign = !!f.country && f.country.toUpperCase() !== 'TR';
  const name = f.fullName.trim();
  if (name.length < 3) return 'Ad soyadı ehliyetteki gibi girin.';
  if (name.length > 200) return 'Ad soyad en fazla 200 karakter olabilir.';
  if (!(LICENCE_CLASSES as readonly string[]).includes(f.licenceClass) && !(foreign && f.licenceClass === 'OTHER')) return 'Ehliyet sınıfı B veya BE olmalı.';
  const birth = parseIsoDate(f.birthDate);
  const issue = parseIsoDate(f.issueDate);
  const expiry = parseIsoDate(f.expiryDate);
  if (!birth || !issue || !expiry) return 'Tarihleri GG.AA.YYYY seçerek girin.';
  if (addYears(birth, MIN_AGE) > day) return 'Ehliyet yüklemek için en az 18 yaşında olmalısınız.';
  if (issue > day) return 'Veriliş tarihi gelecekte olamaz.';
  if (!foreign && issue < addYears(birth, MIN_AGE)) return 'Veriliş tarihi 18. doğum gününden sonra olmalı.';
  if (expiry <= day) return 'Geçerlilik tarihi bugünden sonra olmalı.';
  if (expiry <= issue) return 'Geçerlilik tarihi veriliş tarihinden sonra olmalı.';
  return null;
}

export function validatePhotos(front: unknown, back: unknown): string | null {
  if (!front) return 'Ehliyetin ön yüz fotoğrafını ekleyin.';
  if (!back) return 'Ehliyetin arka yüz fotoğrafını ekleyin.';
  return null;
}

/** JPEG/PNG only. Takes the picker's mimeType or falls back to the file name. */
export function photoType(mimeType: string | null | undefined, name: string | null | undefined): 'image/jpeg' | 'image/png' | null {
  const m = (mimeType ?? '').toLowerCase();
  if (m === 'image/jpeg' || m === 'image/jpg') return 'image/jpeg';
  if (m === 'image/png') return 'image/png';
  const n = (name ?? '').toLowerCase();
  if (/\.jpe?g$/.test(n)) return 'image/jpeg';
  if (/\.png$/.test(n)) return 'image/png';
  return null;
}

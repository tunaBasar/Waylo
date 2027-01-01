import { api } from '@/lib/api';
import { trT, type TFn } from '@/lib/i18n';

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
  /** DECISIONS-3112: ISO country (TR default), optional third image, rentals waiting for this licence. */
  country?: string;
  hasExtraFile?: boolean;
  waitingRentals?: number;
  nearestDeadline?: string | null;
}

export interface LicenceForm { fullName: string; licenceClass: string; birthDate: string; issueDate: string; expiryDate: string; country?: string }

export const LICENCE_PATH = '/profile#ehliyet';
export const LICENCE_KVKK_NOTE = 'Ehliyet bilgileriniz (ad soyad, sınıf, tarihler, veren ülke) ve fotoğraflarınız (ön yüz, arka yüz, varsa tercüme veya uluslararası sürücü belgesi) yalnızca araç kiralama doğrulaması için kullanılır.';
/** What the rental company receives (feedback s2): the name, after approval also class and expiry; never photos or birth date. */
export const LICENCE_PARTNER_NOTE = 'Kiraladığınız firma adınızı ve soyadınızı, profilinizde varsa telefon numaranızı, ehliyetiniz onaylanınca ehliyet sınıfını ve geçerlilik tarihini görür; fotoğraflarınızı ve doğum tarihinizi görmez.';

const LICENCE_CODES = [
  'DRIVER_LICENCE_REQUIRED', 'DRIVER_LICENCE_PENDING', 'DRIVER_LICENCE_REJECTED',
  'DRIVER_LICENCE_EXPIRED', 'DRIVER_LICENCE_CLASS', 'DRIVER_LICENCE_TOO_NEW', 'DRIVER_TOO_YOUNG',
];

export function isLicenceCode(code: string | null | undefined): boolean {
  return !!code && LICENCE_CODES.includes(code);
}

export function statusLabel(status: LicenceStatus, t: TFn = trT): string {
  return t(status === 'APPROVED' ? 'Onaylandı' : status === 'REJECTED' ? 'Reddedildi' : 'Onay bekliyor');
}

function rejectedText(reason: string | null | undefined, t: TFn = trT): string {
  const r = (reason ?? '').trim().replace(/[.\s]+$/, '');
  return r ? t('Ehliyetiniz onaylanmadı: {reason}. Yeniden yükleyin.', { reason: r }) : t('Ehliyetiniz onaylanmadı. Yeniden yükleyin.');
}

/** PERSONA-FIXES 9.5: card line for a signed-in person without an approved licence. */
export const LICENCE_NEEDED_LINE = 'Onaylı ehliyet gerekir';

/** True when a signed-in person cannot order a car (no licence or rejected). PENDING may order (DECISIONS-3112 2.1, the
 *  24 hour rule is in licence-wait.ts licenceOrderNote). `undefined` = not known, never blocks. */
export function needsLicence(licence: { status: LicenceStatus } | null | undefined): boolean {
  return licence !== undefined && (licence === null || licence.status === 'REJECTED');
}

/** PERSONA-FIXES 9.5: the explanation "Kirala" opens before anything is sent. */
export function licenceGateText(licence: { status: LicenceStatus; rejectReason?: string | null } | null | undefined, t: TFn = trT): string {
  if (licence?.status === 'PENDING') return t(LICENCE_PENDING_TEXT);
  if (licence?.status === 'REJECTED') return rejectedText(licence.rejectReason, t);
  return t('Araç kiralamak için onaylı ehliyet gerekir. Ehliyetinizi yükleyin.');
}

/** Text of DRIVER_LICENCE_PENDING: since DECISIONS-3112 2.1 only when the pickup is within 24 hours (also the cart's
 *  "buy the rest without the car" trigger, PERSONA-FIXES 9.5). */
export const LICENCE_IN_REVIEW_TEXT = 'Ehliyetiniz onay bekliyor. Onaylanınca bu aracı kiralayabilirsiniz.';
export const LICENCE_PENDING_TEXT = 'Araç alışına 24 saatten az kaldı. Ehliyetiniz onaylanmadan bu araç ayrılamaz.';

/** Order error code -> contract text, or null when it is not a licence error. TOO_YOUNG keeps the server text. */
export function licenceErrorMessage(code: string | null | undefined, serverMessage?: string | null, t: TFn = trT): string | null {
  const msg = serverMessage ?? '';
  switch (code) {
    case 'DRIVER_LICENCE_REQUIRED': return t('Araç kiralamak için onaylı ehliyet gerekir. Ehliyetinizi yükleyin.');
    // persona i6: the 24 h sentence only for the 24 h case (the server says it); a licence in review far ahead is not that
    case 'DRIVER_LICENCE_PENDING': return /24/.test(msg) ? t(LICENCE_PENDING_TEXT) : t(LICENCE_IN_REVIEW_TEXT);
    case 'DRIVER_LICENCE_REJECTED': {
      const m = msg.match(/onaylanmad[ıi]:\s*(.+?)\.?\s*(Yeniden y[üu]kleyin\.?)?$/i);
      return rejectedText(m ? m[1] : null, t);
    }
    case 'DRIVER_LICENCE_EXPIRED': return t('Ehliyetinizin geçerlilik tarihi dönüş tarihinden önce bitiyor.');
    case 'DRIVER_LICENCE_CLASS': return t('Bu araç için B sınıfı ehliyet gerekir.');
    case 'DRIVER_LICENCE_TOO_NEW': {
      const n = msg.match(/(\d+)\s*y[ıi]ll[ıi]k/i)?.[1] ?? msg.match(/\d+/)?.[0];
      return n ? t('Bu araç sınıfı için ehliyetiniz en az {count} yıllık olmalı.', { count: Number(n) }) : (msg && t === trT ? msg : t('Ehliyetiniz bu araç sınıfı için yeterince eski değil.'));
    }
    // Turkish keeps the server text (contract); other languages never show it raw, the age is taken from it
    case 'DRIVER_TOO_YOUNG': {
      if (msg && t === trT) return msg;
      const age = msg.match(/\d+/)?.[0];
      return age ? t('Sürücü en az {count} yaşında olmalı.', { count: Number(age) }) : t('Şoför yaş min gerekliliği karşılanmıyor.');
    }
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

/** PERSONA-FIXES 8.5: no date is filled in for the person; sending waits for all three. */
export const LICENCE_DATES_MISSING = 'Doğum, veriliş ve geçerlilik tarihini seçin.';
export const LICENCE_DATE_PLACEHOLDER = 'Seçin';
export const licenceDatesChosen = (f: Pick<LicenceForm, 'birthDate' | 'issueDate' | 'expiryDate'>): boolean =>
  !!f.birthDate && !!f.issueDate && !!f.expiryDate;

/** Which field a form problem belongs to (the screen marks these fields, it never reads the sentence). */
export type LicenceField = 'fullName' | 'licenceClass' | 'birthDate' | 'issueDate' | 'expiryDate';
export type LicenceProblemCode = 'NAME_SHORT' | 'NAME_LONG' | 'CLASS_INVALID' | 'DATES_MISSING' | 'DATES_INVALID' | 'UNDER_18'
  | 'ISSUE_FUTURE' | 'ISSUE_BEFORE_18' | 'EXPIRY_PAST' | 'EXPIRY_BEFORE_ISSUE';
export interface LicenceProblem { code: LicenceProblemCode; fields: LicenceField[] }

const DATE_FIELDS: LicenceField[] = ['birthDate', 'issueDate', 'expiryDate'];
/** Turkish sentence of a problem code, shown through t(). */
export const LICENCE_PROBLEM_TEXT: Record<LicenceProblemCode, string> = {
  NAME_SHORT: 'Ad soyadı ehliyetteki gibi girin.',
  NAME_LONG: 'Ad soyad en fazla 200 karakter olabilir.',
  CLASS_INVALID: 'Ehliyet sınıfı B veya BE olmalı.',
  DATES_MISSING: LICENCE_DATES_MISSING,
  DATES_INVALID: 'Geçerli tarihler girin.',
  UNDER_18: 'Ehliyet yüklemek için en az 18 yaşında olmalısınız.',
  ISSUE_FUTURE: 'Veriliş tarihi gelecekte olamaz.',
  ISSUE_BEFORE_18: 'Veriliş tarihi 18. doğum gününden sonra olmalı.',
  EXPIRY_PAST: 'Geçerlilik tarihi bugünden sonra olmalı.',
  EXPIRY_BEFORE_ISSUE: 'Geçerlilik tarihi veriliş tarihinden sonra olmalı.',
};

/** Mirrors the backend rules: age >= 18 today, issue after the 18th birthday and not in the future, expiry after today and issue. */
export function licenceFormProblem(f: LicenceForm, today: Date = new Date()): LicenceProblem | null {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // DECISIONS-3112 2.5: a foreign licence may be "Diğer" and has no "issued after the 18th birthday" rule
  const foreign = !!f.country && f.country.toUpperCase() !== 'TR';
  const name = f.fullName.trim();
  if (name.length < 3) return { code: 'NAME_SHORT', fields: ['fullName'] };
  if (name.length > 200) return { code: 'NAME_LONG', fields: ['fullName'] };
  if (f.licenceClass !== 'B' && f.licenceClass !== 'BE' && !(foreign && f.licenceClass === 'OTHER')) return { code: 'CLASS_INVALID', fields: ['licenceClass'] };
  if (!f.birthDate || !f.issueDate || !f.expiryDate) return { code: 'DATES_MISSING', fields: DATE_FIELDS.filter(k => !f[k]) };
  const birth = parseIso(f.birthDate), issue = parseIso(f.issueDate), expiry = parseIso(f.expiryDate);
  if (!birth || !issue || !expiry) return { code: 'DATES_INVALID', fields: DATE_FIELDS };
  if (addYears(birth, 18) > day) return { code: 'UNDER_18', fields: ['birthDate'] };
  if (issue > day) return { code: 'ISSUE_FUTURE', fields: ['issueDate'] };
  if (!foreign && issue < addYears(birth, 18)) return { code: 'ISSUE_BEFORE_18', fields: ['birthDate', 'issueDate'] };
  if (expiry <= day) return { code: 'EXPIRY_PAST', fields: ['expiryDate'] };
  if (expiry <= issue) return { code: 'EXPIRY_BEFORE_ISSUE', fields: ['expiryDate'] };
  return null;
}

/** The Turkish sentence of licenceFormProblem (callers pass it through t()). */
export function validateLicenceForm(f: LicenceForm, today: Date = new Date()): string | null {
  const p = licenceFormProblem(f, today);
  return p ? LICENCE_PROBLEM_TEXT[p.code] : null;
}

/** JPEG or PNG, by declared type or file name. */
export function isLicenceImage(file: { type?: string; name?: string } | null | undefined): boolean {
  if (!file) return false;
  const t = (file.type ?? '').toLowerCase();
  if (t === 'image/jpeg' || t === 'image/png') return true;
  return /\.(jpe?g|png)$/i.test(file.name ?? '');
}

export function validateLicenceFiles(front: { type?: string; name?: string } | null, back: { type?: string; name?: string } | null): string | null {
  if (!front) return 'Ehliyetin ön yüz fotoğrafını seçin.';
  if (!back) return 'Ehliyetin arka yüz fotoğrafını seçin.';
  if (!isLicenceImage(front) || !isLicenceImage(back)) return 'Yalnızca JPEG veya PNG yükleyebilirsiniz.';
  return null;
}

/** Pending first (DECISIONS-3112 2.4: nearest rental deadline first, none last), then newest first. Input untouched. */
export function sortLicencesForAdmin<T extends { status: string; createdAt: string; nearestDeadline?: string | null }>(list: T[]): T[] {
  const rank = (s: string) => (s === 'PENDING' ? 0 : 1);
  const dl = (x: T) => (x.status === 'PENDING' && x.nearestDeadline ? x.nearestDeadline : '\uffff');
  return [...list].sort((a, b) => rank(a.status) - rank(b.status) || dl(a).localeCompare(dl(b)) || b.createdAt.localeCompare(a.createdAt));
}

export const driverLicenceApi = {
  /** Null when no licence is uploaded (404). */
  async get(): Promise<DriverLicence | null> {
    try { return (await api.get<DriverLicence>('/api/driver-licence')).data ?? null; }
    catch (e) { if ((e as { status?: number }).status === 404) return null; throw e; }
  },
  upload(f: LicenceForm, front: File, back: File, extra?: File | null) {
    const form = new FormData();
    form.append('front', front);
    form.append('back', back);
    if (extra) form.append('extra', extra);
    form.append('country', (f.country ?? 'TR').toUpperCase());
    form.append('fullName', f.fullName.trim());
    form.append('licenceClass', f.licenceClass);
    form.append('birthDate', f.birthDate);
    form.append('issueDate', f.issueDate);
    form.append('expiryDate', f.expiryDate);
    return api.postForm<DriverLicence>('/api/driver-licence', form);
  },
  remove: () => api.del('/api/driver-licence'),
  adminList: (status?: string, country?: string) => {
    const q = new URLSearchParams();
    if (status) q.set('status', status);
    if (country) q.set('country', country);
    const s = q.toString();
    return api.get<AdminDriverLicence[]>(`/api/admin/driver-licences${s ? `?${s}` : ''}`);
  },
  adminFile: (id: string, side: 'front' | 'back' | 'extra') => api.getBlob(`/api/admin/driver-licences/${encodeURIComponent(id)}/files/${side}`),
  /** licenceClass B or BE is required when the licence was sent as "Diğer" (OTHER). */
  approve: (id: string, licenceClass?: string) => api.post<unknown>(`/api/admin/driver-licences/${encodeURIComponent(id)}/approve`, licenceClass ? { licenceClass } : {}),
  reject: (id: string, reason: string) => api.post<unknown>(`/api/admin/driver-licences/${encodeURIComponent(id)}/reject`, { reason }),
};
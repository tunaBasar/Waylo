/**
 * Hotel documents (PARTNER-ONBOARDING-CONTRACT 1): types, API client and pure helpers.
 * A hotel organization proves it is a lawful accommodation business with the vergi levhası (organization level)
 * and the ministry tourism certificate of each hotel; a Waylo admin checks both.
 * Field names mirror the hotel-service DTOs (contract 1.3 and 1.4).
 */
import { api, ApiError } from './api';

export type HotelDocumentType = 'TAX_CERTIFICATE' | 'TOURISM_CERTIFICATE';
export type HotelDocumentStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type RequirementState = 'APPROVED' | 'PENDING' | 'EXPIRED' | 'REJECTED' | 'MISSING';

export const HOTEL_DOCUMENT_TYPES: HotelDocumentType[] = ['TAX_CERTIFICATE', 'TOURISM_CERTIFICATE'];

export const HOTEL_DOC_LABEL: Record<HotelDocumentType, string> = {
  TAX_CERTIFICATE: 'Vergi levhası',
  TOURISM_CERTIFICATE: 'Turizm işletmesi belgesi (Kültür ve Turizm Bakanlığı)',
};

export const TOURISM_CERTIFICATE_HINT =
  'Basit konaklama turizm işletmesi belgesi de kabul edilir. Belge numarası tesis sayfanızda gösterilir; yasa bunu zorunlu tutar.';

/**
 * y8: how the number is written so the review accepts it at once (the reviewer refused "48-1234" and accepted
 * "2019/48-1234 Sınıf: Pansiyon"): belge yılı, il kodu ile sıra numarası and the sınıf (kind) of the facility.
 */
export const TOURISM_NUMBER_EXAMPLE = '2019/48-1234, Sınıf: Pansiyon';
export const TOURISM_NUMBER_HELP =
  `Belgenin üst kısmındaki "Belge Tarihi ve No" satırından yılı ve numarayı, türün yazdığı satırdan sınıfı yazın. Örnek: ${TOURISM_NUMBER_EXAMPLE}`;

/** Live check while typing; null when the number has year, number and class. */
export function tourismNumberProblem(raw: string): string | null {
  const n = raw.trim();
  if (!n) return null;
  const missing: string[] = [];
  if (!/(^|\D)(19|20)\d{2}(\D|$)/.test(n)) missing.push('belge yılı');
  if (!/\d+\s*[-/]\s*\d+/.test(n.replace(/(^|\D)(19|20)\d{2}\s*\//, '$1'))) missing.push('numara (örneğin 48-1234)');
  if (!/sınıf|sinif|pansiyon|otel|apart|butik|konaklama|tatil köyü|motel|kamp/i.test(n)) missing.push('sınıfı (örneğin Pansiyon)');
  return missing.length ? `Eksik: ${missing.join(', ')}. Örnek: ${TOURISM_NUMBER_EXAMPLE}` : null;
}

export const ADMIN_CHECK_HINT =
  'Belge numarasını e-Devlet\'teki Turizm İşletme Belgeli Tesis Sorgulama hizmetinde kontrol edin; belge sahibi firma unvanıyla aynı olmalı. Numara yıl, numara ve sınıfı içerir (örnek: 2019/48-1234, Sınıf: Pansiyon); işletme bunu yazarken aynı kuralı görür.';

export const DOCUMENTS_MISSING_MESSAGE = 'Siteye koymak için belgelerinizin onaylanması gerekiyor.';

export const REQUIREMENT_STATE_LABEL: Record<RequirementState, string> = {
  APPROVED: 'Onaylandı',
  PENDING: 'İncelemede',
  EXPIRED: 'Süresi doldu',
  REJECTED: 'Reddedildi',
  MISSING: 'Yüklenmedi',
};

export const REQUIREMENT_STATE_TONE: Record<RequirementState, 'success' | 'warning' | 'error' | 'neutral'> = {
  APPROVED: 'success',
  PENDING: 'warning',
  EXPIRED: 'error',
  REJECTED: 'error',
  MISSING: 'neutral',
};

export const DOCUMENT_STATUS_LABEL: Record<HotelDocumentStatus, string> = {
  PENDING: 'İncelemede',
  APPROVED: 'Onaylandı',
  REJECTED: 'Reddedildi',
};

export const DOCUMENT_STATUS_TONE: Record<HotelDocumentStatus, 'success' | 'warning' | 'error'> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
};

export interface HotelDocument {
  id: string;
  type: HotelDocumentType;
  hotelId: string | null;
  hotelName: string | null;
  documentNumber: string;
  validUntil: string | null;
  status: HotelDocumentStatus;
  rejectReason: string | null;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  reviewedAt: string | null;
}

export interface AdminHotelDocument extends HotelDocument {
  organizationId: string;
  organizationName: string | null;
  organizationDeleted?: boolean;
  hotelCity: string | null;
}

export interface HotelDocumentRequirement {
  type: HotelDocumentType;
  hotelId: string | null;
  hotelName: string | null;
  state: RequirementState;
  documentId: string | null;
  rejectReason: string | null;
}

export interface HotelDocumentStatusResponse {
  complete: boolean;
  requirements: HotelDocumentRequirement[];
}

export interface HotelDocumentUpload {
  file: File;
  type: HotelDocumentType;
  documentNumber: string;
  validUntil: string | null;
  hotelId: string | null;
}

const enc = encodeURIComponent;
const P = (orgId: string) => `/api/partner/organizations/${enc(orgId)}/hotel-documents`;

export const hotelDocumentsApi = {
  list: (orgId: string) => api.get<HotelDocument[]>(P(orgId)),
  status: (orgId: string) => api.get<HotelDocumentStatusResponse>(`${P(orgId)}/status`),
  upload: (orgId: string, body: HotelDocumentUpload) => {
    const fd = new FormData();
    fd.append('file', body.file);
    fd.append('type', body.type);
    fd.append('documentNumber', body.documentNumber);
    if (body.validUntil) fd.append('validUntil', body.validUntil);
    if (body.hotelId) fd.append('hotelId', body.hotelId);
    return api.postForm<HotelDocument>(P(orgId), fd);
  },
  download: (orgId: string, id: string) => api.getBlob(`${P(orgId)}/${enc(id)}/file`),
  /** Public certificate number of a public hotel (null when none is approved). 404 for a hotel that is not public. */
  certificate: (hotelId: string) => api.get<{ number: string | null }>(`/api/hotels/${enc(hotelId)}/tourism-certificate`),
};

export const adminHotelDocumentsApi = {
  list: (status: HotelDocumentStatus) => api.get<AdminHotelDocument[]>(`/api/admin/hotel-documents?status=${enc(status)}`),
  download: (id: string) => api.getBlob(`/api/admin/hotel-documents/${enc(id)}/file`),
  approve: (id: string) => api.post<AdminHotelDocument>(`/api/admin/hotel-documents/${enc(id)}/approve`, {}),
  reject: (id: string, reason: string) => api.post<AdminHotelDocument>(`/api/admin/hotel-documents/${enc(id)}/reject`, { reason }),
};

/** 409 DOCUMENTS_MISSING from a publication request or decision. */
export function isDocumentsMissing(err: unknown): boolean {
  return err instanceof ApiError && err.status === 409 && err.code === 'DOCUMENTS_MISSING';
}

/** Row title: the type label, plus the hotel name for a per-hotel requirement. */
export function requirementTitle(r: Pick<HotelDocumentRequirement, 'type' | 'hotelName'>): string {
  return r.type === 'TOURISM_CERTIFICATE' && r.hotelName ? `${HOTEL_DOC_LABEL[r.type]}, ${r.hotelName}` : HOTEL_DOC_LABEL[r.type];
}

/** True when a new upload makes sense for this state (anything that is not already approved or waiting for review). */
export function canUploadFor(state: RequirementState): boolean {
  return state === 'MISSING' || state === 'REJECTED' || state === 'EXPIRED';
}

/** Number of requirements already APPROVED, for "2 / 3 onaylandı". */
export function approvedCount(reqs: Pick<HotelDocumentRequirement, 'state'>[]): number {
  return reqs.filter(r => r.state === 'APPROVED').length;
}

/** Requirements that still block a publication request, as readable names. */
export function missingRequirementNames(reqs: HotelDocumentRequirement[]): string[] {
  return reqs.filter(r => r.state === 'MISSING' || r.state === 'REJECTED' || r.state === 'EXPIRED').map(requirementTitle);
}

/** Uploaded and waiting for Waylo's review: shown on a neutral line, never as missing (contract 4.5). */
export function inReviewRequirementNames(reqs: HotelDocumentRequirement[]): string[] {
  return reqs.filter(r => r.state === 'PENDING').map(requirementTitle);
}

/** Client check that mirrors the backend upload rules; returns a message or null. */
export function validateHotelDocumentUpload(input: {
  type: HotelDocumentType; documentNumber: string; hotelId: string | null; hasFile: boolean;
}): string | null {
  if (!input.hasFile) return 'Bir dosya seçin.';
  const number = input.documentNumber.trim();
  if (!number) return 'Belge numarasını yazın.';
  if (number.length > 100) return 'Belge numarası en fazla 100 karakter olabilir.';
  if (input.type === 'TOURISM_CERTIFICATE' && !input.hotelId) return 'Turizm belgesi için bir tesis seçin.';
  if (input.type === 'TOURISM_CERTIFICATE') return tourismNumberProblem(number);
  return null;
}

/** dd.MM.yyyy in Istanbul time, from an ISO date (yyyy-MM-dd) or an instant. Empty for null. */
export function formatDocDate(value: string | null | undefined): string {
  if (!value) return '';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const d = dateOnly ? new Date(`${value}T12:00:00Z`) : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: dateOnly ? 'UTC' : 'Europe/Istanbul' });
}

/** Public hotel page line; null when the hotel has no approved certificate number. */
export function certificateLine(number: string | null | undefined): string | null {
  const n = number?.trim();
  return n ? `Kültür ve Turizm Bakanlığı belge no: ${n}` : null;
}

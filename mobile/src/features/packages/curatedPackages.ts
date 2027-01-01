/**
 * D118 "Hazır paketler" (docs/contracts/CURATED-PACKAGES-CONTRACT.md): wire types, Turkish texts and pure helpers.
 * Import-free on purpose: the same file lives in frontend/src/lib/curated-packages.ts and
 * mobile/src/features/packages/curatedPackages.ts. Keep both copies identical; every client calls the paths with
 * its own api wrapper. No prices here: a package stores none, every price is live (contract section 0).
 */

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);
// Customer texts are Turkish source keys: constants are translated where shown, functions take `t` last.
const t: TFn = trT;

export type PackageOwnerType = 'WAYLO' | 'PARTNER';
export type PackageStatus = 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED' | 'ARCHIVED';
export type PackageTransportMode = 'FLIGHT' | 'BUS' | 'NONE';
export type PackageCarCategory = 'ECONOMY' | 'COMPACT' | 'MIDSIZE' | 'FULLSIZE' | 'SUV' | 'MINIVAN' | 'VAN' | 'LUXURY';

export interface CuratedPackage {
  id: string;
  ownerType: PackageOwnerType;
  creatorName: string;
  title: string;
  summary: string;
  description: string | null;
  city: string;
  nights: number;
  /** ISO dates of the check-in window; null = open. */
  startFrom: string | null;
  startTo: string | null;
  hotel: {
    id: string; name: string; stars: number | null; coverMediaId: string | null; coverCredit: string | null;
    roomTypeId: string | null; roomTypeName: string | null;
  };
  transport: { mode: PackageTransportMode; originCity: string | null };
  car: { branchId: string; branchName: string; category: string | null } | null;
  publishedAt: string | null;
}

export interface ManagedCuratedPackage extends CuratedPackage {
  status: PackageStatus;
  rejectionReason: string | null;
  organizationId: string | null;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  orderCount: number;
}

export interface CuratedPackagePage { items: CuratedPackage[]; page: number; size: number; total: number }
export interface ManagedCuratedPackagePage { items: ManagedCuratedPackage[]; page: number; size: number; total: number }

export interface CuratedPackageRequest {
  title: string;
  summary: string;
  description?: string | null;
  nights: number;
  startFrom?: string | null;
  startTo?: string | null;
  hotelId: string;
  roomTypeId?: string | null;
  roomTypeName?: string | null;
  transportMode: PackageTransportMode;
  originCity?: string | null;
  carBranchId?: string | null;
  carBranchName?: string | null;
  carCategory?: string | null;
}

/** What "Paketi planla" writes into the planner (contract section 7). */
export interface PackagePreset {
  id: string;
  title: string;
  roomTypeId: string | null;
  carBranchId: string | null;
  carCategory: string | null;
  transportMode: PackageTransportMode;
  originCity: string | null;
}

/** Cart-level tag; checkout sends its id as curatedPackageId. */
export interface PackageTag { id: string; title: string }

// ── Paths ───────────────────────────────────────────────────────────────────

const enc = encodeURIComponent;
function query(params: Record<string, string | number | null | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined) continue;
    const s = String(v).trim();
    if (s) parts.push(`${enc(k)}=${enc(s)}`);
  }
  return parts.join('&');
}

export const curatedPackagePaths = {
  /** dateFrom/dateTo (yyyy-MM-dd, z4): only packages whose whole trip fits between them. */
  list: (q: { city?: string | null; dateFrom?: string | null; dateTo?: string | null; page?: number; size?: number } = {}) =>
    `/api/curated-packages?${query({ city: q.city, dateFrom: q.dateFrom, dateTo: q.dateTo, page: q.page ?? 0, size: q.size ?? 12 })}`,
  get: (id: string) => `/api/curated-packages/${enc(id)}`,
  partner: (orgId: string) => `/api/partner/organizations/${enc(orgId)}/curated-packages`,
  partnerOne: (orgId: string, id: string) => `/api/partner/organizations/${enc(orgId)}/curated-packages/${enc(id)}`,
  partnerAction: (orgId: string, id: string, action: 'submit' | 'withdraw') =>
    `/api/partner/organizations/${enc(orgId)}/curated-packages/${enc(id)}/${action}`,
  adminList: (q: { status?: PackageStatus | null; ownerType?: PackageOwnerType | null; page?: number; size?: number } = {}) =>
    `/api/admin/curated-packages?${query({ status: q.status, ownerType: q.ownerType, page: q.page ?? 0, size: q.size ?? 20 })}`,
  adminBase: '/api/admin/curated-packages',
  adminOne: (id: string) => `/api/admin/curated-packages/${enc(id)}`,
  adminAction: (id: string, action: 'publish' | 'reject' | 'unpublish') => `/api/admin/curated-packages/${enc(id)}/${action}`,
};

// ── Texts ───────────────────────────────────────────────────────────────────

export const PACKAGE_SHELF_TITLE = t('Hazır paketler');
export const PACKAGE_ALL_TEXT = t('Tüm paketler');
export const PACKAGE_PLAN_BUTTON = t('Paketi planla');
export const PACKAGE_BADGE = t('Pakette');
export const PACKAGE_INCLUDED_TITLE = t('Pakette neler var');
export const PACKAGE_UNAVAILABLE_TEXT = t('Bu hazır paket artık satışta değil. Ürünleri tek tek satın alabilirsiniz.');
export const PACKAGE_PARTNER_EMPTY_TEXT = 'Henüz paketiniz yok. Otelinizi ulaşım ve araçla birlikte hazır paket olarak sunun.';
export const PACKAGE_NEW_TEXT = 'Yeni paket';
export const PACKAGE_WAYLO_NEW_TEXT = 'Yeni Waylo paketi';
export const PACKAGE_ANY_ROOM_TEXT = t('Oda seçimi sizde');
export const PACKAGE_ANY_ROOM_OPTION = 'Oda seçimini müşteri yapsın';
export const PACKAGE_ANY_CATEGORY_OPTION = 'Fark etmez';
export const PACKAGE_TAG_REMOVE_TEXT = t('Paketten ayır');
export const PACKAGE_PRICE_NOTE = t('Fiyat, seçtiğiniz tarihlere göre canlı olarak hesaplanır.');

export const PACKAGE_STATUS_TEXT: Record<PackageStatus, string> = {
  DRAFT: 'Taslak',
  PENDING_REVIEW: 'İncelemede',
  PUBLISHED: 'Yayında',
  REJECTED: 'Reddedildi',
  ARCHIVED: 'Arşivlendi',
};

export const TRANSPORT_MODE_TEXT: Record<PackageTransportMode, string> = { FLIGHT: t('Uçak'), BUS: t('Otobüs'), NONE: t('Ulaşım yok') };

export const CAR_CATEGORY_TEXT: Record<PackageCarCategory, string> = {
  ECONOMY: t('Ekonomi'), COMPACT: t('Kompakt'), MIDSIZE: t('Orta'), FULLSIZE: t('Büyük'),
  SUV: 'SUV', MINIVAN: 'Minivan', VAN: 'Van', LUXURY: t('Lüks'),
};
export const CAR_CATEGORIES = Object.keys(CAR_CATEGORY_TEXT) as PackageCarCategory[];

export function creatorText(p: Pick<CuratedPackage, 'ownerType' | 'creatorName'>, t: TFn = trT): string {
  return p.ownerType === 'WAYLO' ? t('Hazırlayan: Waylo') : t('Hazırlayan: {name}', { name: p.creatorName });
}

export const nightsText = (n: number, t: TFn = trT): string => t('{count} gece', { count: n });
export const salesText = (n: number, t: TFn = trT): string => t('{count} satış', { count: n });
export const tagText = (title: string, t: TFn = trT): string => t('Hazır paket: {title}', { title });

function categoryText(c: string | null | undefined, t: TFn): string | null {
  return c && c in CAR_CATEGORY_TEXT ? t(CAR_CATEGORY_TEXT[c as PackageCarCategory]) : null;
}

/** "Pakette neler var" lines (contract section 7), in order: hotel, transport, car. */
export function includedLines(p: Pick<CuratedPackage, 'hotel' | 'nights' | 'transport' | 'car'>, t: TFn = trT): string[] {
  const lines = [t('Otel: {hotel} · {room} · {nights}', { hotel: p.hotel.name, room: p.hotel.roomTypeName || t(PACKAGE_ANY_ROOM_TEXT), nights: nightsText(p.nights, t) })];
  const origin = p.transport.originCity;
  if (p.transport.mode === 'FLIGHT' && origin) lines.push(t('Ulaşım: {city} çıkışlı uçak, gidiş-dönüş', { city: origin }));
  if (p.transport.mode === 'BUS' && origin) lines.push(t('Ulaşım: {city} çıkışlı otobüs, gidiş-dönüş', { city: origin }));
  if (p.car) {
    const cat = categoryText(p.car.category, t);
    lines.push(cat ? t('Araç: {branch} · {category} · konaklama boyunca', { branch: p.car.branchName, category: cat }) : t('Araç: {branch} · konaklama boyunca', { branch: p.car.branchName }));
  }
  return lines;
}

/** Icons of the card, in order. */
export function packageParts(p: Pick<CuratedPackage, 'transport' | 'car'>): ('HOTEL' | 'FLIGHT' | 'BUS' | 'CAR')[] {
  const parts: ('HOTEL' | 'FLIGHT' | 'BUS' | 'CAR')[] = ['HOTEL'];
  if (p.transport.mode === 'FLIGHT') parts.push('FLIGHT');
  if (p.transport.mode === 'BUS') parts.push('BUS');
  if (p.car) parts.push('CAR');
  return parts;
}

/** Party limit of the detail page: flights 9, buses 5, hotel only 10. */
export function maxAdultsFor(mode: PackageTransportMode): number {
  return mode === 'FLIGHT' ? 9 : mode === 'BUS' ? 5 : 10;
}

// ── Dates (ISO yyyy-mm-dd, UTC calendar arithmetic) ─────────────────────────

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
export const PACKAGE_HORIZON_DAYS = 180;

export function addDaysIso(iso: string, n: number): string {
  const m = ISO_DATE.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function stayFor(start: string, nights: number): { checkIn: string; checkOut: string } {
  return { checkIn: start, checkOut: addDaysIso(start, nights) };
}

/** Allowed check-in dates: not before today or the window start, not after the window end (or today + 180). */
export function startBounds(p: Pick<CuratedPackage, 'startFrom' | 'startTo'>, today: string): { min: string; max: string } | null {
  const min = p.startFrom && p.startFrom > today ? p.startFrom : today;
  const max = p.startTo ?? addDaysIso(today, PACKAGE_HORIZON_DAYS);
  return max < min ? null : { min, max };
}

export function inBounds(date: string, b: { min: string; max: string } | null): boolean {
  return !!b && ISO_DATE.test(date) && date >= b.min && date <= b.max;
}

// ── Planner and cart ────────────────────────────────────────────────────────

export function presetFrom(p: CuratedPackage): PackagePreset {
  return {
    id: p.id, title: p.title, roomTypeId: p.hotel.roomTypeId, carBranchId: p.car?.branchId ?? null,
    carCategory: p.car?.category ?? null, transportMode: p.transport.mode, originCity: p.transport.originCity,
  };
}

export const tagFrom = (p: Pick<CuratedPackage, 'id' | 'title'>): PackageTag => ({ id: p.id, title: p.title });

/** Extra top-level field of POST /api/orders/package. */
export function checkoutPackageField(tag: PackageTag | null | undefined): { curatedPackageId?: string } {
  return tag?.id ? { curatedPackageId: tag.id } : {};
}

// ── Errors and form checks ──────────────────────────────────────────────────

const FIELD_TEXT: Record<string, string> = {
  title: 'başlık', summary: 'kısa açıklama', description: 'açıklama', nights: 'gece sayısı',
  startFrom: 'ilk giriş tarihi', startTo: 'son giriş tarihi', hotelId: 'otel', roomTypeId: 'oda tipi',
  roomTypeName: 'oda tipi', transportMode: 'ulaşım', originCity: 'kalkış şehri', carBranchId: 'araç şubesi',
  carBranchName: 'araç şubesi', carCategory: 'araç sınıfı', reason: 'gerekçe',
};

export function packageErrorText(code: string | null | undefined, field?: string | null): string | null {
  switch (code) {
    case 'PACKAGE_NOT_FOUND': return 'Paket bulunamadı veya artık yayında değil.';
    case 'PACKAGE_INVALID': return field ? `Paket bilgilerini kontrol edin: ${FIELD_TEXT[field] ?? field}.` : 'Paket bilgilerini kontrol edin.';
    case 'PACKAGE_NOT_EDITABLE': return 'Yayındaki veya incelemedeki paket düzenlenemez. Önce yayından kaldırın.';
    case 'PACKAGE_STATE': return 'Paketin durumu bu işleme uygun değil. Sayfayı yenileyin.';
    case 'PACKAGE_LIMIT': return 'En fazla 50 paket oluşturabilirsiniz. Kullanmadıklarınızı arşivleyin.';
    case 'PACKAGE_UNAVAILABLE': return PACKAGE_UNAVAILABLE_TEXT;
    default: return null;
  }
}

/** Case- and Turkish-diacritics-insensitive city key. */
export function foldCity(s: string | null | undefined): string {
  return (s ?? '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' } as Record<string, string>)[c] ?? c)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ').trim();
}

const len = (s: string | null | undefined) => (s ?? '').trim().length;

/** First problem of the editor form (same rules as the server, contract section 2), or null. */
export function validateRequest(r: CuratedPackageRequest, hotelCity?: string | null): { field: string; text: string } | null {
  const bad = (field: string, text: string) => ({ field, text });
  if (len(r.title) < 5 || len(r.title) > 80) return bad('title', 'Başlık 5 ile 80 karakter arasında olmalı.');
  if (len(r.summary) < 10 || len(r.summary) > 200) return bad('summary', 'Kısa açıklama 10 ile 200 karakter arasında olmalı.');
  if (len(r.description) > 2000) return bad('description', 'Açıklama en fazla 2000 karakter olabilir.');
  if (!r.hotelId) return bad('hotelId', 'Bir otel seçin.');
  if (!Number.isInteger(r.nights) || r.nights < 1 || r.nights > 21) return bad('nights', 'Gece sayısı 1 ile 21 arasında olmalı.');
  if (r.transportMode !== 'NONE') {
    if (len(r.originCity) < 2 || len(r.originCity) > 80) return bad('originCity', 'Kalkış şehrini yazın.');
    if (hotelCity && foldCity(r.originCity) === foldCity(hotelCity)) return bad('originCity', 'Kalkış şehri otelin şehrinden farklı olmalı.');
  }
  if (r.carBranchId && (len(r.carBranchName) < 2 || len(r.carBranchName) > 200)) return bad('carBranchId', 'Araç şubesini yeniden seçin.');
  if (r.carCategory && !(r.carCategory in CAR_CATEGORY_TEXT)) return bad('carCategory', 'Araç sınıfını yeniden seçin.');
  if (r.startFrom && r.startTo && r.startTo < r.startFrom) return bad('startTo', 'Son giriş tarihi ilk giriş tarihinden önce olamaz.');
  return null;
}

// ── Panel actions (contract section 3) ──────────────────────────────────────

export type PartnerAction = 'EDIT' | 'SUBMIT' | 'WITHDRAW' | 'ARCHIVE';
export type AdminAction = 'EDIT' | 'PUBLISH' | 'REJECT' | 'UNPUBLISH' | 'ARCHIVE';

export function partnerActions(status: PackageStatus): PartnerAction[] {
  switch (status) {
    case 'DRAFT':
    case 'REJECTED': return ['EDIT', 'SUBMIT', 'ARCHIVE'];
    case 'PENDING_REVIEW':
    case 'PUBLISHED': return ['WITHDRAW', 'ARCHIVE'];
    default: return [];
  }
}

export function partnerActionText(a: PartnerAction, status: PackageStatus): string {
  switch (a) {
    case 'EDIT': return 'Düzenle';
    case 'SUBMIT': return 'İncelemeye gönder';
    case 'WITHDRAW': return status === 'PENDING_REVIEW' ? 'İncelemeden geri çek' : 'Yayından kaldır';
    default: return 'Arşivle';
  }
}

export function adminActions(p: Pick<ManagedCuratedPackage, 'ownerType' | 'status'>): AdminAction[] {
  if (p.status === 'ARCHIVED') return [];
  if (p.ownerType === 'WAYLO') {
    if (p.status === 'DRAFT') return ['EDIT', 'PUBLISH', 'ARCHIVE'];
    if (p.status === 'PUBLISHED') return ['UNPUBLISH', 'ARCHIVE'];
    return ['ARCHIVE'];
  }
  if (p.status === 'PENDING_REVIEW') return ['PUBLISH', 'REJECT', 'ARCHIVE'];
  if (p.status === 'PUBLISHED') return ['REJECT', 'ARCHIVE'];
  return ['ARCHIVE'];
}

export function adminActionText(a: AdminAction, p: Pick<ManagedCuratedPackage, 'ownerType' | 'status'>): string {
  switch (a) {
    case 'EDIT': return 'Düzenle';
    case 'PUBLISH': return 'Yayınla';
    case 'REJECT': return p.status === 'PUBLISHED' ? 'Yayından kaldır' : 'Reddet';
    case 'UNPUBLISH': return 'Yayından kaldır';
    default: return 'Arşivle';
  }
}

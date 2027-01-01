/**
 * Car rental types and API client for customer and admin pages.
 *
 * Reuses type names from partner-car.ts where they overlap (Category, Transmission, FuelType, etc.)
 * and adds customer/admin-specific types. All pure helpers live at the bottom so tests can import
 * them without the api dependency.
 */
import { api, ApiError, ADMIN_CANNOT_PURCHASE_MESSAGE, SALES_CLOSED_MESSAGE, connectionErrorText } from './api';
import type { Category, Transmission, FuelType, DocumentStatus, RentalStatus } from './partner-car';
import type { Rental as PartnerRental } from './partner-car';
import type { TFn } from './i18n';

/** Turkish default of the texts below (no runtime import, the node tests load this file alone). */
const trT: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (all, k: string) => (values && k in values ? String(values[k]) : all));

// ── API response types ──────────────────────────────────────────────────────

/** i7-6: one date form per language, inline so node tests load this file without imports (same rule as lib/short-date). */
const dateSep = (): string => (typeof document !== 'undefined' && document.documentElement.lang === 'en' ? '/' : '.');
export interface Branch {
  id: string;
  organizationId: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  openTime: string;
  closeTime: string;
  active: boolean;
}

export interface CarOffer {
  pickupBranchId: string;
  returnBranchId: string;
  organizationId: string;
  category: Category;
  transmission: Transmission;
  exampleModel: string;
  seatCount: number;
  fuelType: FuelType;
  chargeableDays: number;
  dailyRate: number;
  oneWayFee: number;
  totalAmount: number;
  currency: string;
  depositAmount: number;
  kmLimitPerDay: number | null;
  extraKmFee: number | null;
  minDriverAge: number;
  minLicenseYears: number;
  authorizationDocumentNumber: string | null;
  /** D125: the server's price lines; more than one = season prices, dailyRate is then their average */
  priceLines?: { days: number; dailyRate: number; season?: string | null }[] | null;
}

export interface CarOrderRequest {
  pickupBranchId: string;
  returnBranchId: string;
  category: Category;
  transmission: Transmission;
  pickupAt: string;
  returnAt: string;
  driverAge: number;
  promoCode?: string;
}

/** Subset of package-booking-service OrderResponse returned by POST /api/orders/car. */
export interface CarOrderResponse {
  id: string;
  status: string;
  totalAmount: number;
  currency: string;
  holdExpiresAt: string | null;
  /** D129: the order's items (the special request goes to the CAR item) */
  items?: { id: string; vertical: string }[];
}

export type CarRental = PartnerRental;

export interface AdminCarVehicle {
  id: string;
  organizationId: string;
  homeBranchId: string;
  plateNumber: string;
  brand: string;
  model: string;
  year: number;
  category: Category;
  transmission: Transmission;
  fuelType: FuelType;
  seatCount: number;
  active: boolean;
}

export interface AdminCarDocument {
  id: string;
  organizationId: string;
  vehicleId: string | null;
  type: string;
  documentNumber: string | null;
  validUntil: string | null;
  status: DocumentStatus;
  rejectReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  storageKey: string;
  uploadedBy: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdminApproveResponse {
  success: boolean;
}

export interface AdminRejectRequest {
  reason: string;
}

// ── API functions ───────────────────────────────────────────────────────────

const enc = encodeURIComponent;

/** Fetch active branches of sellable orgs. Optional city filter. */
export function getCarBranches(city?: string): Promise<{ data: Branch[] }> {
  const qs = city ? `?city=${enc(city)}` : '';
  return api.get<Branch[]>(`/api/car-branches${qs}`);
}

/** Fetch car offers for the given search parameters. */
/**
 * i6-2: a place with desks of several companies sends every desk ("pickupBranchId" and "returnBranchId" repeat, at most
 * 10); the server pairs each company with its own return desk. pickupIds/returnIds given win over the single ids.
 */
export function placeQuery(params: { pickupBranchId: string; returnBranchId: string; pickupIds?: string[]; returnIds?: string[]; pickupAt: string; returnAt: string; driverAge: number }): string {
  const qs = new URLSearchParams();
  for (const id of (params.pickupIds?.length ? params.pickupIds : [params.pickupBranchId]).slice(0, 10)) qs.append('pickupBranchId', id);
  for (const id of (params.returnIds?.length ? params.returnIds : [params.returnBranchId]).slice(0, 10)) qs.append('returnBranchId', id);
  qs.set('pickupAt', params.pickupAt);
  qs.set('returnAt', params.returnAt);
  qs.set('driverAge', String(params.driverAge));
  return qs.toString();
}

export function getCarOffers(params: {
  pickupBranchId: string;
  returnBranchId: string;
  pickupIds?: string[];
  returnIds?: string[];
  pickupAt: string;
  returnAt: string;
  driverAge: number;
}): Promise<{ data: CarOffer[] }> {
  return api.get<CarOffer[]>(`/api/car-offers?${placeQuery(params)}`);
}

/** An offer of the city search: pickup and return at the same branch (SEARCH-DISCOVERY-CONTRACT.md section 26). */
export interface CityCarOffer extends CarOffer {
  branchName: string;
  branchAddress: string;
  companyName: string;
}

/** Offers of every sellable branch of a city (GET /api/car-offers/city), sorted by total, company, branch. */
export function getCityCarOffers(params: {
  city: string;
  pickupAt: string;
  returnAt: string;
  driverAge: number;
}): Promise<{ data: CityCarOffer[] }> {
  const qs = new URLSearchParams({
    city: params.city,
    pickupAt: params.pickupAt,
    returnAt: params.returnAt,
    driverAge: String(params.driverAge),
  }).toString();
  return api.get<CityCarOffer[]>(`/api/car-offers/city?${qs}`);
}

/** Categories that cannot be offered for the searched times (GET /api/car-offers/unavailable, UX-FIXES-CONTRACT 8). */
export interface CarUnavailable {
  category: Category;
  transmission: Transmission;
  exampleModel: string;
  seatCount: number;
  fuelType: FuelType;
  dailyRate: number;
  currency: string;
  reason: 'FULLY_BOOKED' | 'DRIVER_TOO_YOUNG';
  minDriverAge: number | null;
  freeFrom: string | null;
  freeUntil: string | null;
}

/** Pickup place name of an offer for the cart line: the city offer's own branchName, else the branch looked up by pickupBranchId. */
export function offerPlaceName(
  offer: { branchName?: string; pickupBranchId: string },
  branches: Pick<Branch, 'id' | 'name'>[],
): string | undefined {
  return offer.branchName ?? branches.find(x => x.id === offer.pickupBranchId)?.name;
}

/** "2026-12-05T10:00:00" -> "05.12". */
export function dayMonth(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}` : '';
}

/** "2026-12-05T10:00:00" -> "05.12.2026". */
export function dayMonthYear(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
}

/** Note under an unavailable car card. */
export function unavailableNote(u: Pick<CarUnavailable, 'reason' | 'minDriverAge' | 'freeFrom' | 'freeUntil'>, t: TFn = trT): string {
  if (u.reason === 'DRIVER_TOO_YOUNG') return t('Sürücü yaşı en az {count} olmalı.', { count: u.minDriverAge ?? 18 });
  if (u.freeFrom && u.freeUntil) return t('Bu tarihlerde dolu. {from} - {to} arası müsait.', { from: dayMonth(u.freeFrom), to: dayMonth(u.freeUntil) });
  return t('Bu tarihlerde dolu.');
}

/** The free stretch as form values, or null when there is none. */
export function freeWindowTimes(u: Pick<CarUnavailable, 'freeFrom' | 'freeUntil'>):
  { pickupDate: string; pickupTime: string; returnDate: string; returnTime: string } | null {
  if (!u.freeFrom || !u.freeUntil) return null;
  return { pickupDate: u.freeFrom.slice(0, 10), pickupTime: u.freeFrom.slice(11, 16), returnDate: u.freeUntil.slice(0, 10), returnTime: u.freeUntil.slice(11, 16) };
}

/** Fetch the categories that are not offered for the same search parameters. Never throws: this list is an extra. */
export async function getCarUnavailable(params: {
  pickupBranchId: string;
  returnBranchId: string;
  pickupIds?: string[];
  returnIds?: string[];
  pickupAt: string;
  returnAt: string;
  driverAge: number;
}): Promise<CarUnavailable[]> {
  const qs = placeQuery(params);
  try {
    const r = await api.get<CarUnavailable[]>(`/api/car-offers/unavailable?${qs}`);
    return r.data ?? [];
  } catch {
    return [];
  }
}

/** Place a car order (POST /api/orders/car). */
export function postCarOrder(body: CarOrderRequest): Promise<{ data: CarOrderResponse }> {
  return api.post<CarOrderResponse>('/api/orders/car', body);
}

/** Fetch current user's car rentals. */
export function getMyRentals(): Promise<{ data: CarRental[] }> {
  return api.get<CarRental[]>('/api/rentals/me');
}

// ── Admin API functions ─────────────────────────────────────────────────────

/** Fetch car documents with optional status filter. */
export function getAdminCarDocuments(status?: string): Promise<{ data: AdminCarDocument[] }> {
  const qs = status ? `?status=${enc(status)}` : '';
  return api.get<AdminCarDocument[]>(`/api/admin/car-documents${qs}`);
}

/** Fetch the raw file bytes for a document (returns blob). */
export async function getAdminCarDocumentFile(documentId: string): Promise<Blob> {
  const res = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080'}/api/admin/car-documents/${enc(documentId)}/file`,
    {
      headers: { 'Authorization': `Bearer ${sessionStorage.getItem('waylo_token') ?? localStorage.getItem('waylo_token') ?? ''}` },
    },
  );
  if (!res.ok) {
    throw new ApiError('Belge dosyası yüklenemedi.', res.status, null);
  }
  return res.blob();
}

/** Approve a car document. */
export function approveCarDocument(documentId: string): Promise<{ data: AdminApproveResponse }> {
  return api.post<AdminApproveResponse>(`/api/admin/car-documents/${enc(documentId)}/approve`, {});
}

/** Reject a car document with a reason. */
export function rejectCarDocument(documentId: string, body: { reason: string }): Promise<{ data: AdminApproveResponse }> {
  return api.post<AdminApproveResponse>(`/api/admin/car-documents/${enc(documentId)}/reject`, body);
}

/** Fetch all admin car vehicles (read-only). */
export function getAdminCarVehicles(): Promise<{ data: AdminCarVehicle[] }> {
  return api.get<AdminCarVehicle[]>('/api/admin/car-vehicles');
}

// ── Display label maps ──────────────────────────────────────────────────────

export const CATEGORY_LABEL: Record<Category, string> = {
  ECONOMY: 'Ekonomi',
  COMPACT: 'Kompakt',
  MIDSIZE: 'Orta',
  FULLSIZE: 'Büyük',
  SUV: 'SUV',
  MINIVAN: 'Minivan',
  LUXURY: 'Lüks',
  VAN: 'Van',
};

export const TRANSMISSION_LABEL: Record<Transmission, string> = {
  AUTOMATIC: 'Otomatik',
  MANUAL: 'Manuel',
};

export const FUEL_LABEL: Record<FuelType, string> = {
  PETROL: 'Benzin',
  DIESEL: 'Dizel',
  LPG: 'LPG',
  HYBRID: 'Hibrit',
  ELECTRIC: 'Elektrik',
};

export const BRANCH_STATUS_LABEL: Record<DocumentStatus, string> = {
  PENDING: 'Onay bekliyor',
  APPROVED: 'Onaylandı',
  REJECTED: 'Reddedildi',
};

export const RENTAL_STATUS_LABEL: Record<RentalStatus, string> = {
  HELD: 'Rezerve edildi',
  CONFIRMED: 'Onaylı',
  CANCELLED: 'İptal edildi',
  EXPIRED: 'Süresi doldu',
};

// ── Pure helpers (no api import) ─────────────────────────────────────────────

/** Generate time slot strings in 30-minute steps from HH:MM to HH:MM. */
export function generateTimeSlots(): string[] {
  const slots: string[] = [];
  for (let h = 0; h < 24; h++) {
    for (const m of [0, 30]) {
      const hh = String(h).padStart(2, '0');
      const mm = String(m).padStart(2, '0');
      slots.push(`${hh}:${mm}`);
    }
  }
  return slots;
}

/** Convert a local date+time (YYYY-MM-DD, HH:mm) into an offsetless local datetime string. */
export function toLocalDateTime(date: string, time: string): string {
  return `${date}T${time}:00`;
}

/** Backend rule (car-rental RentalRules): pickup must be at least 2 hours from now. */
export const MIN_PICKUP_LEAD_MS = 2 * 3600 * 1000;

/**
 * Client-side check of the 2 hour lead time, so the customer sees why instead of the generic INVALID_TIME text.
 * `pickupAt` is the offsetless local datetime of the form (browser local time); returns null when it is fine.
 */
export function pickupLeadError(pickupAt: string, nowMs: number, t: TFn = trT): string | null {
  const at = new Date(pickupAt).getTime();
  if (Number.isNaN(at)) return t('Geçersiz tarih veya saat formatı.');
  if (at < nowMs + MIN_PICKUP_LEAD_MS) {
    return t('Gidiş zamanı en az 2 saat sonrası olmalı. Daha ileri bir saat veya tarih seçin.');
  }
  return null;
}

/**
 * Format an offsetless local datetime string (e.g. "2026-11-05T10:00:00")
 * as a Turkish locale date-time, without timezone conversion.
 */
export function formatLocalDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):\d{2}$/);
    if (!match) return iso;
    const [, year, month, day, hour, minute] = match;
    const sep = dateSep();
    return `${day}${sep}${month}${sep}${year} ${hour}:${minute}`;
  } catch {
    return iso;
  }
}

/** Map a backend error (the error itself or just its code) to a Turkish user-facing message; a connection problem says so first. */
export function errorToMessage(err: unknown, fallback: string, t: TFn = trT): string {
  const conn = connectionErrorText(err);
  if (conn) return t(conn);
  const code = typeof err === 'string' ? err : (err as { code?: string | null } | null)?.code;
  switch (code) {
    case 'NO_VEHICLE_AVAILABLE':
      return t('Seçilen tarihlerde müsait araç bulunamadı.');
    case 'DRIVER_TOO_YOUNG':
      return t('Sürücü bu araç için gereken en düşük yaşta değil.');
    case 'OUTSIDE_BRANCH_HOURS':
      return t('Seçilen saat şube çalışma saatleri dışında.');
    case 'INVALID_TIME':
      return t('Geçersiz tarih veya saat formatı.');
    case 'ROUTE_NOT_OFFERED':
      return t('Giden-dönüş rotası için araç kiralama teklifi bulunmuyor.');
    case 'COMMISSION_RATE_MISSING':
      return t(SALES_CLOSED_MESSAGE);
    case 'ADMIN_CANNOT_PURCHASE':
      return t(ADMIN_CANNOT_PURCHASE_MESSAGE);
    default:
      return fallback;
  }
}

/** Format a Turkish date-time from an ISO string. */
export function formatDateTime(iso: string | null | undefined, locale = 'tr-TR'): string {
  if (!iso) return '';
  try {
    // a time without a zone is the wall clock of the place (Türkiye): read it as Istanbul time, show it in Istanbul time,
    // so a phone in Berlin reads the same hour (i6: "08:00" for a 10:00 return)
    const date = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(iso) || iso.length === 10 ? iso : `${iso}+03:00`);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleString(locale, {
      timeZone: 'Europe/Istanbul',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

// ── Admin vehicle list (F59) ────────────────────────────────────────────────

/**
 * Sellability of one vehicle in the admin list. When car-rental-service could not reach auth-service (restart), it
 * sends sellabilityKnown=false: that is "unknown", not a confirmed "Kiralanamaz". Older payloads without the field
 * count as known.
 */
export type AdminSellability = 'SELLABLE' | 'NOT_SELLABLE' | 'UNKNOWN';

export function adminSellability(v: { sellable: boolean; sellabilityKnown?: boolean | null }): AdminSellability {
  if (v.sellabilityKnown === false) return 'UNKNOWN';
  return v.sellable ? 'SELLABLE' : 'NOT_SELLABLE';
}

/** Counts for the admin summary row; unknown vehicles are not counted as "Kiralanamaz". */
export function adminSellabilityCounts(list: { sellable: boolean; sellabilityKnown?: boolean | null }[]): {
  sellable: number; notSellable: number; unknown: number;
} {
  const counts = { sellable: 0, notSellable: 0, unknown: 0 };
  for (const v of list) {
    const s = adminSellability(v);
    if (s === 'SELLABLE') counts.sellable++;
    else if (s === 'NOT_SELLABLE') counts.notSellable++;
    else counts.unknown++;
  }
  return counts;
}

/** Shown above the admin list when at least one vehicle's status could not be determined. */
export const SELLABILITY_UNKNOWN_HINT =
  'İşletme bilgisi şu an alınamadı (servis yeniden başlıyor olabilir). Bu araçların satış durumu geçici olarak bilinmiyor; sayfayı biraz sonra yenileyin.';
/**
 * i6-2: one line per place. Branches of the same city and the same place name (case and spaces folded) are one place;
 * the line says how many companies have a desk there ("Antalya Havalimanı (AYT) · 2 firma").
 */
export interface CarPlace { key: string; label: string; ids: string[]; companies: number }

export function carPlaces<B extends { id: string; name: string; city: string; organizationId?: string | null }>(branches: readonly B[], label: (b: B) => string): CarPlace[] {
  const fold = (s: string) => s.toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
  const map = new Map<string, { label: string; ids: string[]; orgs: Set<string> }>();
  for (const b of branches) {
    const key = `${fold(b.city ?? '')}|${fold(b.name)}`;
    const e = map.get(key) ?? { label: label(b), ids: [], orgs: new Set<string>() };
    e.ids.push(b.id);
    e.orgs.add(b.organizationId ?? b.id);
    map.set(key, e);
  }
  return [...map.entries()].map(([key, e]) => ({ key, label: e.label, ids: e.ids.slice(0, 10), companies: e.orgs.size }));
}

/** The place of a branch id (first match), or null. */
export const placeOf = (places: readonly CarPlace[], id: string): CarPlace | null => places.find(p => p.ids.includes(id)) ?? null;

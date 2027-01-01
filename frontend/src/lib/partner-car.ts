/**
 * Partner car rental domain types and API client.
 *
 * Kept free of React and DOM APIs on purpose: it only depends on the `api` transport.
 * Field names mirror the car-rental-service DTOs exactly.
 */
import { api } from './api';

// ── shared enums (string unions, values identical to backend enums) ──────────

export type BusinessType = 'HOTEL' | 'CAR_RENTAL' | 'BUS' | 'TRAVEL_AGENCY';
export type LegalType = 'COMPANY' | 'INDIVIDUAL';
export type RentalStatus = 'HELD' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
export type DocumentStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type Category = 'ECONOMY' | 'COMPACT' | 'MIDSIZE' | 'FULLSIZE' | 'SUV' | 'MINIVAN' | 'VAN' | 'LUXURY';
export type Transmission = 'MANUAL' | 'AUTOMATIC';
export type FuelType = 'PETROL' | 'DIESEL' | 'HYBRID' | 'ELECTRIC' | 'LPG';

/** ISO calendar date, e.g. "2027-03-01". */
export type IsoDate = string;

// ── display label maps ───────────────────────────────────────────────────────

export const CATEGORY_LABEL: Record<Category, string> = {
  ECONOMY: 'Ekonomi',
  COMPACT: 'Kompakt',
  MIDSIZE: 'Orta',
  FULLSIZE: 'Büyük',
  SUV: 'SUV',
  MINIVAN: 'Minivan',
  VAN: 'Van',
  LUXURY: 'Lüks',
};

export const TRANSMISSION_LABEL: Record<Transmission, string> = {
  MANUAL: 'Manuel',
  AUTOMATIC: 'Otomatik',
};

export const FUEL_LABEL: Record<FuelType, string> = {
  PETROL: 'Benzin',
  DIESEL: 'Dizel',
  HYBRID: 'Hibrit',
  ELECTRIC: 'Elektrikli',
  LPG: 'LPG',
};

export const RENTAL_STATUS_LABEL: Record<RentalStatus, string> = {
  HELD: 'Rezerve edildi',
  CONFIRMED: 'Onaylı',
  CANCELLED: 'İptal edildi',
  EXPIRED: 'Süresi doldu',
};

export const DOCUMENT_STATUS_LABEL: Record<DocumentStatus, string> = {
  PENDING: 'Onay bekliyor',
  APPROVED: 'Onaylandı',
  REJECTED: 'Reddedildi',
};

// ── document types allowed per legal type ────────────────────────────────────

/** Document types allowed at the organization level, keyed by legalType. */
export const ORG_DOCUMENT_TYPES: Record<LegalType, DocumentType[]> = {
  COMPANY: ['RENTAL_AUTHORIZATION', 'TAX_CERTIFICATE'],
  INDIVIDUAL: ['IDENTITY_DOCUMENT'],
};

export type OrgDocumentType = 'RENTAL_AUTHORIZATION' | 'TAX_CERTIFICATE' | 'IDENTITY_DOCUMENT';
export type VehicleDocumentType = 'VEHICLE_REGISTRATION' | 'RENTAL_INSURANCE' | 'TRAFFIC_INSURANCE';
export type DocumentType = OrgDocumentType | VehicleDocumentType;

const DOCUMENT_TYPE_LABEL: Record<DocumentType, string> = {
  RENTAL_AUTHORIZATION: 'Araç kiralama yetki belgesi',
  TAX_CERTIFICATE: 'Vergi levhası',
  IDENTITY_DOCUMENT: 'Nüfus cüzdanı / kimlik',
  VEHICLE_REGISTRATION: 'Araç ruhsatı',
  RENTAL_INSURANCE: 'Araç kiralama sigortası (kasko)',
  TRAFFIC_INSURANCE: 'Zorunlu trafik sigortası',
};

/** Help text that follows the chosen car document type (contract 4.8). */
export const CAR_DOC_HINT: Partial<Record<DocumentType, string>> = {
  RENTAL_AUTHORIZATION: 'Araç kiralama yetki belgenizin numarasını ve bitiş tarihini yazın.',
  TAX_CERTIFICATE: 'Vergi levhanızın son halini yükleyin. Bitiş tarihi gerekmez.',
  IDENTITY_DOCUMENT: 'Kimliğinizin ön ve arka yüzünü okunur şekilde yükleyin.',
  VEHICLE_REGISTRATION: 'Araç ruhsatı; plaka ile eşleşen araç seçilmelidir.',
  RENTAL_INSURANCE: 'Geçerli kasko poliçesi; araç seçin ve poliçe bitiş tarihini yazın.',
  TRAFFIC_INSURANCE: 'Geçerli zorunlu trafik sigortası; araç seçin ve bitiş tarihini yazın.',
};

export function documentTypeLabel(t: DocumentType | string): string {
  return Object.prototype.hasOwnProperty.call(DOCUMENT_TYPE_LABEL, t) ? DOCUMENT_TYPE_LABEL[t as DocumentType] : 'Bilinmiyor';
}

/** car-rental DocumentType.validUntilRequired: every type except the tax certificate has an expiry (F74). */
export function carDocumentNeedsValidUntil(t: DocumentType): boolean {
  return t !== 'TAX_CERTIFICATE';
}

/** Banner text for missing organization documents (F63): Turkish labels, never the raw enum. */
export function missingOrgDocumentsText(types: string[]): string {
  const labels = types.map(documentTypeLabel);
  return `Eksik işletme belgeleri: ${labels.join(', ')}. Belgeler sayfasından yükleyin.`;
}

/** Returns the set of valid document types for this legal type at the org level. */
export function orgDocumentTypesFor(legalType: LegalType | undefined): OrgDocumentType[] {
  return legalType === 'COMPANY'
    ? ['RENTAL_AUTHORIZATION', 'TAX_CERTIFICATE']
    : legalType === 'INDIVIDUAL'
      ? ['IDENTITY_DOCUMENT']
      : [];
}

// ── Branch ───────────────────────────────────────────────────────────────────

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
  createdAt: string | null;
  updatedAt: string | null;
}

export interface BranchCreateRequest {
  name: string;
  city: string;
  address: string;
  phone: string;
  openTime: string;
  closeTime: string;
}

export interface BranchUpdateRequest {
  name?: string;
  city?: string;
  address?: string;
  phone?: string;
  openTime?: string;
  closeTime?: string;
  active?: boolean;
}

// ── Vehicle ──────────────────────────────────────────────────────────────────

export interface Vehicle {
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
  sellable: boolean;
  missingDocuments: string[];
  createdAt: string | null;
  updatedAt: string | null;
}

export interface VehicleCreateRequest {
  homeBranchId: string;
  plateNumber: string;
  brand: string;
  model: string;
  year: number;
  category: Category;
  transmission: Transmission;
  fuelType: FuelType;
  seatCount: number;
}

export interface VehicleUpdateRequest {
  homeBranchId?: string;
  plateNumber?: string;
  brand?: string;
  model?: string;
  year?: number;
  category?: Category;
  transmission?: Transmission;
  fuelType?: FuelType;
  seatCount?: number;
  active?: boolean;
}

// ── Category Rate ────────────────────────────────────────────────────────────

export interface CategoryRate {
  id: string;
  organizationId: string;
  branchId: string;
  category: Category;
  transmission: Transmission;
  currency: string;
  dailyRate: number;
  depositAmount: number;
  kmLimitPerDay: number | null;
  extraKmFee: number | null;
  minDriverAge: number;
  minLicenseYears: number;
}

export interface CategoryRateItem {
  branchId: string;
  category: Category;
  transmission: Transmission;
  currency: string;
  dailyRate: number;
  depositAmount: number;
  kmLimitPerDay: number | null;
  extraKmFee: number | null;
  minDriverAge: number;
  minLicenseYears: number;
}

export interface CategoryRatesUpsertRequest {
  items: CategoryRateItem[];
}

// ── One-way Route ────────────────────────────────────────────────────────────

export interface OneWayRoute {
  id: string;
  organizationId: string;
  fromBranchId: string;
  toBranchId: string;
  fee: number;
  currency: string;
}

export interface OneWayRouteItem {
  fromBranchId: string;
  toBranchId: string;
  fee: number;
  currency: string;
}

export interface OneWayRoutesReplaceRequest {
  routes: OneWayRouteItem[];
}

// ── Document ─────────────────────────────────────────────────────────────────

export interface Document {
  id: string;
  organizationId: string;
  vehicleId: string | null;
  type: DocumentType;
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

export interface DocumentUploadRequest {
  file: File;
  type: DocumentType;
  documentNumber: string;
  validUntil: string | null;
  vehicleId: string | null;
}

// ── Rental ───────────────────────────────────────────────────────────────────

export interface Rental {
  id: string;
  organizationId: string;
  customerId: string;
  vehicleId: string;
  pickupBranchId: string;
  returnBranchId: string;
  category: Category;
  transmission: Transmission;
  pickupAt: string;
  returnAt: string;
  chargeableDays: number;
  dailyRate: number;
  oneWayFee: number;
  totalAmount: number;
  currency: string;
  depositAmount: number;
  kmLimitPerDay: number | null;
  driverAge: number;
  status: RentalStatus;
  holdExpiresAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  /** Licence summary of the renter (HELD/CONFIRMED only), null when none. No photos, no birth date. */
  driverLicence?: DriverLicenceSummary | null;
  /** The order id; the customer sees its first 8 characters as "Sipariş #…". */
  orderCorrelationId?: string | null;
  /** Partner list: the phone of the customer's profile, when he entered one. */
  customerPhone?: string | null;
}

export interface DriverLicenceSummary {
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  licenceClass: string;
  expiryDate: IsoDate;
  fullName: string | null;
  verifiedAt: string | null;
}

/** Partner line: "Ehliyet: Onayli, B sinifi, gecerlilik 15.01.2045 (dogrulandi 29.11.2026)". */
/**
 * Live run 31.12: the status chip of a rental. While the renter's licence still waits for approval (ordered on a pending
 * licence, DECISIONS-3112 2.4) the chip says so in the waiting colour instead of a green "Onaylı".
 */
export function rentalStatusChip(r: Pick<Rental, 'status' | 'driverLicence'>): { label: string; tone: 'success' | 'warning' | 'error' | 'neutral' } {
  const waiting = (r.status === 'HELD' || r.status === 'CONFIRMED') && r.driverLicence?.status === 'PENDING';
  if (waiting) return { label: 'Ehliyet bekleniyor', tone: 'warning' };
  return {
    label: RENTAL_STATUS_LABEL[r.status],
    tone: r.status === 'CONFIRMED' ? 'success' : r.status === 'CANCELLED' ? 'error' : r.status === 'EXPIRED' ? 'neutral' : 'warning',
  };
}

export function formatDriverLicence(l: DriverLicenceSummary | null | undefined): string {
  if (!l) return 'Ehliyet bilgisi yok';
  if (l.status === 'PENDING' && !l.licenceClass) return 'Ehliyet onayı bekleniyor'; // DECISIONS-3112 2.4: ordered on a pending licence
  const status = l.status === 'APPROVED' ? 'Onaylı' : l.status === 'PENDING' ? 'Onay bekliyor' : 'Reddedildi';
  const dmy = (iso: string) => {
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}.${m}.${y}`;
  };
  // verifiedAt is an Instant: show its calendar day in Istanbul time, not the UTC date.
  const istanbulDay = (instant: string) => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric',
    }).formatToParts(new Date(instant));
    const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';
    return `${get('day')}.${get('month')}.${get('year')}`;
  };
  const verified = l.verifiedAt ? ` (doğrulandı ${istanbulDay(l.verifiedAt)})` : '';
  return `Ehliyet: ${status}, ${l.licenceClass} sınıfı, geçerlilik ${dmy(l.expiryDate)}${verified}`;
}

// ── Status ───────────────────────────────────────────────────────────────────

export interface PartnerCarStatus {
  sellable: boolean;
  missingOrgDocuments: string[];
  individualGateOpen: boolean;
}

// ── API functions ────────────────────────────────────────────────────────────

const enc = encodeURIComponent;

export const partnerCarApi = {
  // status
  status: (orgId: string) =>
    api.get<PartnerCarStatus>(`/api/partner/organizations/${enc(orgId)}/status`),

  // branches
  branches: (orgId: string) =>
    api.get<Branch[]>(`/api/partner/organizations/${enc(orgId)}/branches`),
  createBranch: (orgId: string, body: BranchCreateRequest) =>
    api.post<Branch>(`/api/partner/organizations/${enc(orgId)}/branches`, body),
  updateBranch: (orgId: string, branchId: string, body: BranchUpdateRequest) =>
    api.put<Branch>(`/api/partner/organizations/${enc(orgId)}/branches/${enc(branchId)}`, body),

  // vehicles
  vehicles: (orgId: string) =>
    api.get<Vehicle[]>(`/api/partner/organizations/${enc(orgId)}/vehicles`),
  createVehicle: (orgId: string, body: VehicleCreateRequest) =>
    api.post<Vehicle>(`/api/partner/organizations/${enc(orgId)}/vehicles`, body),
  updateVehicle: (orgId: string, vehicleId: string, body: VehicleUpdateRequest) =>
    api.put<Vehicle>(`/api/partner/organizations/${enc(orgId)}/vehicles/${enc(vehicleId)}`, body),
  deactivateVehicle: (orgId: string, vehicleId: string) =>
    api.post<Vehicle>(`/api/partner/organizations/${enc(orgId)}/vehicles/${enc(vehicleId)}/deactivate`, {}),
  activateVehicle: (orgId: string, vehicleId: string) =>
    api.post<Vehicle>(`/api/partner/organizations/${enc(orgId)}/vehicles/${enc(vehicleId)}/activate`, {}),

  // rates
  rates: (orgId: string) =>
    api.get<CategoryRate[]>(`/api/partner/organizations/${enc(orgId)}/rates`),
  upsertRates: (orgId: string, body: CategoryRatesUpsertRequest) =>
    api.put<CategoryRate[]>(`/api/partner/organizations/${enc(orgId)}/rates`, body),

  // one-way routes
  oneWayRoutes: (orgId: string) =>
    api.get<OneWayRoute[]>(`/api/partner/organizations/${enc(orgId)}/one-way-routes`),
  replaceOneWayRoutes: (orgId: string, body: OneWayRoutesReplaceRequest) =>
    api.put<OneWayRoute[]>(`/api/partner/organizations/${enc(orgId)}/one-way-routes`, body),

  // documents
  documents: (orgId: string) =>
    api.get<Document[]>(`/api/partner/organizations/${enc(orgId)}/documents`),
  uploadDocument: (orgId: string, body: DocumentUploadRequest) => {
    const fd = new FormData();
    fd.append('file', body.file);
    fd.append('type', body.type);
    fd.append('documentNumber', body.documentNumber);
    if (body.validUntil) fd.append('validUntil', body.validUntil);
    if (body.vehicleId) fd.append('vehicleId', body.vehicleId);
    return api.postForm<Document>(`/api/partner/organizations/${enc(orgId)}/documents`, fd);
  },
  downloadDocument: (orgId: string, documentId: string) =>
    api.getBlob(`/api/partner/organizations/${enc(orgId)}/documents/${enc(documentId)}/file`),

  // rentals
  rentals: (orgId: string) =>
    api.get<Rental[]>(`/api/partner/organizations/${enc(orgId)}/rentals`),
  /** One page of one phase tab with the tab numbers (hog 01.01.2027); query: phase, q, day, page, size. */
  rentalPage: (orgId: string, query: string) =>
    api.get<{
      items: Rental[]; states: import('./car-return').RentalState[];
      counts: Partial<Record<import('./car-return').ReturnPhase, number>>; page: number; size: number; total: number;
    }>(`/api/partner/organizations/${enc(orgId)}/rentals/page?${query}`),
};

// ── pure helpers ─────────────────────────────────────────────────────────────

/** Sort order for vehicle categories (ECONOMY first, LUXURY last). */
export const CATEGORY_ORDER: Category[] = [
  'ECONOMY', 'COMPACT', 'MIDSIZE', 'FULLSIZE', 'SUV', 'MINIVAN', 'VAN', 'LUXURY',
];

/** Sort order for transmissions (MANUAL first, AUTOMATIC last). */
export const TRANSMISSION_ORDER: Transmission[] = ['MANUAL', 'AUTOMATIC'];

/**
 * Returns a stable key identifying a rate row.
 * Uses `id` for existing rates, or `category~transmission` for new (id-less) items.
 */
export function rateKey(item: { id?: string } & Pick<CategoryRateItem, 'category' | 'transmission'>): string {
  return item.id ?? `${item.category}~${item.transmission}`;
}

/**
 * Returns category+transmission pairs available (not yet defined) for a branch.
 * Excludes rows that already exist in the branch's rate list.
 */
export function availableCombinations(branchRates: CategoryRateItem[]): { category: Category; transmission: Transmission }[] {
  const existing = new Set(branchRates.map(r => `${r.category}~${r.transmission}`));
  return CATEGORY_ORDER.flatMap(cat =>
    TRANSMISSION_ORDER.map(trans => ({ category: cat, transmission: trans }))
      .filter(({ category, transmission }) => !existing.has(`${category}~${transmission}`))
  );
}

/**
 * Validation errors for a single rate item, keyed by field name.
 * Returns an object with field -> error-message entries (empty object when valid).
 */
export function validateRateItem(item: CategoryRateItem): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!item.category) errors.category = 'Kategori seçilmeli';
  if (!item.transmission) errors.transmission = 'Vites seçilmeli';
  if (item.dailyRate <= 0) errors.dailyRate = 'Günlük fiyat 0\'dan büyük olmalıdır';
  if (item.depositAmount < 0) errors.depositAmount = 'Garanti miktar negatif olamaz';
  if (item.kmLimitPerDay !== null && item.kmLimitPerDay < 0) errors.kmLimitPerDay = 'Günlük km sınırı negatif olamaz';
  if (item.extraKmFee !== null && item.extraKmFee < 0) errors.extraKmFee = 'Ek km ücreti negatif olamaz';
  if (typeof item.minDriverAge !== 'number' || item.minDriverAge < 18 || item.minDriverAge > 99)
    errors.minDriverAge = 'Min sürücü yaşı 18-99 aralığında olmalıdır';
  if (typeof item.minLicenseYears !== 'number' || item.minLicenseYears < 0 || item.minLicenseYears > 50)
    errors.minLicenseYears = 'Min ehliyet yılı 0-50 aralığında olmalıdır';
  return errors;
}

/**
 * Sort rate items by CATEGORY_ORDER, then by TRANSMISSION_ORDER within each category.
 */
export function sortRatesByOrder(items: CategoryRateItem[]): CategoryRateItem[] {
  return [...items].sort((a, b) => {
    const catDiff = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
    if (catDiff !== 0) return catDiff;
    return TRANSMISSION_ORDER.indexOf(a.transmission) - TRANSMISSION_ORDER.indexOf(b.transmission);
  });
}

/**
 * Format a time string (HH:mm) for display. If the string is invalid, return it raw.
 */
export function formatTime(t: string): string {
  if (!t || typeof t !== 'string') return t || '';
  // The backend sends LocalTime as "07:00:00" (F66): seconds are accepted and dropped.
  const match = t.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/);
  if (!match) return t;
  return `${match[1].replace(/^0/, '')}:${match[2]}`;
}

/**
 * Keep a server time ("09:00:00") as the "HH:mm" the form fields use.
 */
export function toHhmm(t: string | null | undefined): string {
  if (!t || typeof t !== 'string') return '';
  const match = t.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/);
  return match ? `${match[1]}:${match[2]}` : t;
}

/**
 * Validate a time string is in HH:mm format within valid ranges.
 */
export function isValidTime(t: string): boolean {
  if (!t || typeof t !== 'string') return false;
  const match = t.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match !== null;
}

/**
 * Compute chargeable days from two ISO date strings.
 * Returns days = ceil(ms between dates / 1440 * 60 * 60 * 1000).
 * Note: the real formula uses minutes and is ceil(minutes/1440), min 1, max 30.
 */
export function computeChargeableDays(pickupAt: string, returnAt: string): number {
  const pickup = new Date(pickupAt).getTime();
  const return_ = new Date(returnAt).getTime();
  const minutes = (return_ - pickup) / 60000;
  const days = Math.ceil(minutes / 1440);
  return Math.max(1, Math.min(30, days));
}

/**
 * Returns the list of all valid vehicle document types (vehicle level).
 */
export function vehicleDocumentTypes(): VehicleDocumentType[] {
  return ['VEHICLE_REGISTRATION', 'RENTAL_INSURANCE', 'TRAFFIC_INSURANCE'];
}

/**
 * Format an offsetless local datetime string as Turkish locale date+time.
 */
export function formatLocalDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):\d{2}$/);
    if (!match) return iso;
    const [, year, month, day, hour, minute] = match;
    return `${day}.${month}.${year} ${hour}:${minute}`;
  } catch {
    return iso;
  }
}

/**
 * Format an offsetless local date string as Turkish locale date.
 */
export function formatLocalDate(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    const parts = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!parts) return iso;
    const [, year, month, day] = parts;
    // Turkish order dd.MM.yyyy (F75); "2027.11.30" read as year-first.
    return `${day}.${month}.${year}`;
  } catch {
    return iso;
  }
}

/** Empty-list text for the admin document queues (F75): says what is empty instead of "Belge bulunamadi". */
export function documentQueueEmptyText(filter: string): string {
  switch (filter) {
    case 'PENDING': return 'Onay bekleyen belge yok.';
    case 'APPROVED': return 'Onaylanmış belge yok.';
    case 'REJECTED': return 'Reddedilmis belge yok.';
    default: return 'Henüz belge yüklenmemiş.';
  }
}

/**
 * Format money with Turkish locale.
 */
export function formatMoney(value: number | null | undefined, currency: string): string {
  if (value == null) return '';
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: currency || 'TRY',
  }).format(value);
}
/** Branch hours for the list: "7/24 açık" for 00:00 to 23:59, else "9:00 - 18:00 (her gün)". */
export function branchHoursText(openTime: string, closeTime: string): string {
  const o = toHhmm(openTime), c = toHhmm(closeTime);
  if (o === '00:00' && c === '23:59') return '7/24 açık';
  return `${formatTime(openTime)} - ${formatTime(closeTime)} (her gün)`;
}

/**
 * Who comes (feedback s2): the driver's name from the licence form (also while it is checked), the order code the customer
 * sees too ("Sipariş #8d6fb3f9") and the plate of the car, or that the car is chosen at pick-up.
 */
export function rentalWho(r: { driverLicence?: { fullName: string | null } | null; orderCorrelationId?: string | null; vehicleId: string | null; customerPhone?: string | null },
  vehicles: { id: string; plateNumber: string }[]): { driver: string; orderCode: string | null; plate: string; phone: string | null } {
  const plate = vehicles.find(v => v.id === r.vehicleId)?.plateNumber;
  return {
    driver: r.driverLicence?.fullName?.trim() || 'Sürücü adı henüz yok',
    orderCode: r.orderCorrelationId ? `Sipariş #${r.orderCorrelationId.slice(0, 8)}` : null,
    plate: plate ? `Plaka ${plate}` : 'Araç teslimde seçilir',
    phone: r.customerPhone?.trim() ? `Tel. ${r.customerPhone.trim()}` : null,
  };
}

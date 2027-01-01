/**
 * Partner (hotel B2B) domain types and API client.
 *
 * Kept free of React and DOM APIs on purpose: it only depends on the `api` transport, so the
 * same types and functions can be lifted into a shared package for the mobile app later.
 * Field names mirror the backend DTOs exactly (auth-service, hotel-service, package-booking-service).
 */
import { api, ApiError } from './api';

// ---------- shared enums (string unions, values identical to backend enums) ----------

export type BusinessType = 'HOTEL' | 'CAR_RENTAL' | 'BUS' | 'TRAVEL_AGENCY';
export type LegalType = 'COMPANY' | 'INDIVIDUAL';
export type OrganizationStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
export type MembershipStatus = 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
export type PartnerRole = 'ORGANIZATION_OWNER' | 'HOTEL_OWNER' | 'HOTEL_MANAGER' | 'HOTEL_STAFF' | 'ORGANIZATION_STAFF';
export type ScopeType = 'ORGANIZATION' | 'HOTEL';
export type CatalogStatus = 'ACTIVE' | 'INACTIVE';
export type MealPlan = 'ROOM_ONLY' | 'BREAKFAST' | 'HALF_BOARD' | 'FULL_BOARD' | 'ALL_INCLUSIVE';
export type CancellationPolicy = 'FREE_CANCELLATION' | 'NON_REFUNDABLE';

/** ISO calendar date, e.g. "2027-03-01". */
export type IsoDate = string;
/** Decimal money value as returned by the backend (JSON number). */
export type Money = number;

// ---------- auth-service ----------

export interface CreateOrganizationRequest {
  name: string;
  businessType: BusinessType;
  legalType: LegalType;
  contactName?: string;
  contactTitle?: string;
  contactPhone?: string;
}

export interface Organization {
  id: string;
  name: string;
  status: OrganizationStatus;
  businessType: BusinessType;
  legalType: LegalType;
  contactName?: string | null;
  contactTitle?: string | null;
  contactPhone?: string | null;
  /** ISO instant of the submitted business application; null while it is a draft. */
  submittedAt?: string | null;
}

export interface RoleGrant {
  role: PartnerRole;
  scopeType: ScopeType;
  scopeId: string;
}

export interface Membership {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  organizationStatus: OrganizationStatus;
  /** auth-service MembershipResponse field names. */
  organizationBusinessType: BusinessType;
  organizationLegalType: LegalType;
  status: MembershipStatus;
  roles: RoleGrant[];
  contactName?: string | null;
  contactTitle?: string | null;
  contactPhone?: string | null;
  submittedAt?: string | null;
}

export interface RoleGrantRequest {
  email: string;
  role: PartnerRole;
  /** Hotels only; empty for ORGANIZATION_STAFF of car rental, bus and travel agency (BUSINESS-STAFF-CONTRACT). */
  hotelId?: string;
}

export interface RoleGrantResult {
  grantId: string;
  userId: string;
  role: PartnerRole;
  scopeType: ScopeType;
  scopeId: string;
}

// ---------- hotel-service ----------

export interface PartnerHotel {
  id: string;
  organizationId: string | null;
  name: string;
  city: string;
  country: string;
  address: string;
  starRating: number;
  description: string | null;
  latitude: number | null;
  longitude: number | null;
  active: boolean;
  /** Publication workflow state (hotel-service V10). Only PUBLISHED hotels are public. */
  publicationStatus: PublicationStatus;
  /** Optimistic version of the live content, used as expectedVersion when opening a content revision. */
  contentVersion: number;
  roomCount: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface HotelRequest {
  name: string;
  city: string;
  country: string;
  address: string;
  starRating: number;
  description?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  organizationId: string;
}

export type PublicationStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'PUBLISHED' | 'REJECTED' | 'SUSPENDED' | 'ARCHIVED';
export type PublicationRequestKind = 'INITIAL' | 'CONTENT_CHANGE';
export type PublicationRequestStatus = 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
export type RevisionStatus = 'DRAFT' | 'SUBMITTED' | 'APPLIED' | 'REJECTED' | 'SUPERSEDED';

export interface PublicationSubmitRequest {
  note?: string;
  /** CONTENT_CHANGE only (hotel PUBLISHED or SUSPENDED). */
  revisionId?: string;
  expectedVersion?: number;
  /** PENDING photos of this hotel attached to the request (max MAX_REQUEST_MEDIA). */
  mediaIds?: string[];
}

export interface PublicationRequestCreated {
  id: string;
  hotelId: string;
  organizationId: string;
  kind: PublicationRequestKind;
  status: PublicationRequestStatus;
  revisionId: string | null;
  submittedBy: string;
  submittedAt: string;
  note: string | null;
  version: number;
  hotelPublicationStatus: PublicationStatus;
  mediaIds?: string[];
}

export interface PublicationRequestSummary {
  id: string;
  mediaCount: number;
  kind: PublicationRequestKind;
  status: PublicationRequestStatus;
  submittedAt: string;
  decidedAt: string | null;
  decision: { decision: string; reason: string | null; actorRole: string; createdAt: string } | null;
}

/** Allowlisted editable hotel content (contract 3.2). */
export interface HotelContent {
  name: string;
  city: string;
  country: string;
  address: string;
  starRating: number;
  description: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface ContentRevision {
  id: string;
  revisionNo: number;
  status: RevisionStatus;
  version: number;
  baseContentVersion: number;
  content: HotelContent;
}

export interface HotelContentView {
  hotelId: string;
  publicationStatus: PublicationStatus;
  contentVersion: number;
  live: HotelContent;
  revision: ContentRevision | null;
}

export interface RoomType {
  id: string;
  hotelId: string;
  code: string;
  name: string;
  description: string | null;
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  sizeSqm: number | null;
  status: CatalogStatus;
  version: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface RoomTypeCreateRequest {
  /** D137: optional, the server makes it from the name */
  code?: string;
  name: string;
  description?: string | null;
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  sizeSqm?: number | null;
}

/**
 * PATCH semantics: omit a field to leave it unchanged. The backend ignores null, so a field cannot be
 * cleared with null: send an empty string for description to clear it. expectedVersion enables
 * optimistic locking.
 */
export interface RoomTypeUpdateRequest {
  name?: string;
  description?: string;
  maxAdults?: number;
  maxChildren?: number;
  maxOccupancy?: number;
  sizeSqm?: number;
  status?: CatalogStatus;
  expectedVersion?: number;
}

export interface RatePlan {
  id: string;
  hotelId: string;
  code: string;
  name: string;
  description: string | null;
  mealPlan: MealPlan;
  cancellationPolicy: CancellationPolicy;
  freeCancellationDaysBefore: number | null;
  status: CatalogStatus;
  version: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface RatePlanCreateRequest {
  /** D137: optional, the server makes it from the name */
  code?: string;
  name: string;
  description?: string | null;
  mealPlan: MealPlan;
  cancellationPolicy: CancellationPolicy;
  /** Required when cancellationPolicy is FREE_CANCELLATION. */
  freeCancellationDaysBefore?: number | null;
}

/** PATCH semantics as RoomTypeUpdateRequest (null/omitted = unchanged, empty string clears description). */
export interface RatePlanUpdateRequest {
  name?: string;
  description?: string;
  mealPlan?: MealPlan;
  cancellationPolicy?: CancellationPolicy;
  freeCancellationDaysBefore?: number | null;
  status?: CatalogStatus;
  expectedVersion?: number;
}

export type RowSource = 'MANUAL' | 'RULE';

export interface DailyInventory {
  id: string | null;
  hotelId: string;
  roomTypeId: string;
  stayDate: IsoDate;
  allotment: number;
  outOfService: number;
  held: number;
  confirmed: number;
  /** Rooms the hotel sold itself (D123 4.1); available already subtracts them. */
  ownSold?: number;
  available: number;
  stopSell: boolean;
  version: number | null;
  updatedAt: string | null;
  /** MANUAL = typed by a partner (rules never touch it), RULE = generated by an automation rule. */
  source?: RowSource;
}

export interface InventoryUpdateItem {
  roomTypeId: string;
  stayDate: IsoDate;
  allotment?: number;
  outOfService?: number;
  stopSell?: boolean;
  expectedVersion?: number | null;
}

export interface DailyRate {
  id: string | null;
  hotelId: string;
  roomTypeId: string;
  ratePlanId: string;
  stayDate: IsoDate;
  occupancy: number;
  amount: Money;
  currency: string;
  version: number | null;
  updatedAt: string | null;
  source?: RowSource;
}

export interface RateUpdateItem {
  roomTypeId: string;
  ratePlanId: string;
  stayDate: IsoDate;
  occupancy: number;
  amount: Money;
  /** ISO 4217, three upper-case letters. */
  currency: string;
  expectedVersion?: number | null;
}

// ---------- hotel automation (inventory and rate rules) ----------

export interface AutomationSummary {
  created: number;
  updated: number;
  skippedExisting: number;
  skippedManual: number;
  skippedPast: number;
  inventoryCreated: number;
  ratesCreated: number;
  skippedUnpriced: number;
}

export interface InventoryRule {
  id: string;
  hotelId: string;
  roomTypeId: string;
  defaultAllotment: number;
  horizonDays: number;
  active: boolean;
  version: number;
  updatedAt: string | null;
}

export interface InventoryRuleRequest {
  defaultAllotment: number;
  horizonDays: number;
  active: boolean;
  expectedVersion?: number | null;
}

export interface RateRule {
  id: string;
  hotelId: string;
  roomTypeId: string;
  ratePlanId: string;
  name: string;
  validFrom: IsoDate | null;
  validTo: IsoDate | null;
  currency: string;
  baseOccupancy: number;
  baseAmount: Money;
  weekendBaseAmount: Money | null;
  extraPersonAmount: Money;
  reducedPersonAmount: Money;
  active: boolean;
  version: number;
  updatedAt: string | null;
}

export interface RateRuleRequest {
  roomTypeId: string;
  ratePlanId: string;
  name: string;
  validFrom?: IsoDate | null;
  validTo?: IsoDate | null;
  currency: string;
  baseOccupancy: number;
  baseAmount: Money;
  weekendBaseAmount?: Money | null;
  extraPersonAmount: Money;
  reducedPersonAmount: Money;
  active: boolean;
  expectedVersion?: number | null;
}

export interface AutomationCoverage {
  roomTypeId: string;
  inventoryUntil: IsoDate | null;
  ratesUntil: IsoDate | null;
}

export interface AutomationOverview {
  inventoryRules: InventoryRule[];
  rateRules: RateRule[];
  coverage: AutomationCoverage[];
}

// ---------- package-booking-service (orders) ----------

export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'FAILED';
export type OrderItemVertical = 'HOTEL' | 'FLIGHT' | 'CAR';

export interface OrderItem {
  id: string;
  orderId: string;
  vertical: OrderItemVertical;
  supplierOrganizationId: string | null;
  productRef: string;
  fulfillmentRef: string | null;
  description: string | null;
  unitAmount: Money;
  quantity: number;
  subtotal: Money;
  currency: string;
  createdAt: string | null;
}

export interface Order {
  id: string;
  customerId: string;
  status: OrderStatus;
  currency: string;
  quoteId: string | null;
  totalAmount: Money;
  notes: string | null;
  version: number;
  items: OrderItem[];
  createdAt: string | null;
  updatedAt: string | null;
}

// ---------- API functions ----------

const enc = encodeURIComponent;

// ---------- team (auth-service) ----------

export interface TeamMember {
  userId: string;
  email: string;
  name: string;
  role: PartnerRole;
  scopeType: ScopeType;
  scopeId: string;
  grantId: string;
  createdAt: string;
}

// ---------- partner orders (package-booking-service) ----------

export type PartnerOrderStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'FAILED';
export type VoucherStatus = 'ACTIVE' | 'REDEEMED' | 'VOID' | 'NO_SHOW';

export interface PartnerOrderItem {
  orderItemId: string;
  orderId: string;
  orderStatus: PartnerOrderStatus;
  orderCreatedAt: string;
  description: string;
  /** null for staff without FINANCE_READ (z3 01.01.2027), also refundAmount */
  amount: Money | null;
  currency: string;
  fulfillmentRef: string | null;
  pickupAt: string | null;
  returnAt: string | null;
  vertical: 'HOTEL' | 'FLIGHT' | 'CAR' | 'BUS' | string;
  checkIn: IsoDate | null;
  checkOut: IsoDate | null;
  passengerFirstName: string | null;
  passengerLastName: string | null;
  voucherStatus: VoucherStatus | null;
  cancelOutcome: string | null;
  refundAmount: Money | null;
  /** Recorded hotel check-out (RM-29); null until the partner checks the guest out. */
  checkedOutAt?: string | null;
  /** Optimistic version of the stay record, sent back as expectedVersion. */
  stayVersion?: number | null;
  /** Hotel stay guests (null for other verticals / legacy rows). */
  adults?: number | null;
  childrenCount?: number | null;
  /** D121: who sleeps in which room, stored at the hold; null on old orders. */
  roomGuests?: { adults: number; childrenAges?: number[] | null }[] | null;
  /** D118: the ready-made package this order was bought through (null for a normal sale). */
  curatedPackageId?: string | null;
  curatedPackageTitle?: string | null;
}

export interface PartnerOrderPage {
  items: PartnerOrderItem[];
  page: number;
  size: number;
  total: number;
}

// ---------- partner earnings (payment-service) ----------

export type EscrowState = 'HELD' | 'RELEASED' | 'REFUNDED';

export interface EarningsRow {
  orderItemId: string;
  vertical: string;
  gross: Money;
  commission: Money;
  partnerNet: Money;
  escrowState: EscrowState;
  /** Not in the contract's earnings spec: used when present, else the single response currency. */
  currency?: string | null;
  /** IYZICO-CONTRACT 4.2: part transferred by iyzico and part Waylo pays itself; absent or 0 on the TEST provider. */
  providerSettledAmount?: Money | null;
  wayloPayableAmount?: Money | null;
  /** IYZICO-CONTRACT 9.1: 1 % e-commerce withholding already inside partnerNet; absent or 0 for exempt partners. */
  withholdingTaxAmount?: Money | null;
  /** PERSONA-FIXES-CONTRACT 1.3: commission rate snapshot at capture (0.08 = %8). */
  commissionRate?: Money | null;
  /** D137: the order of the row (payment-service since D137), absent on older servers. */
  orderId?: string | null;
  /** D150: hotel of the item (package-booking), absent when not known. */
  hotelId?: string | null;
  hotelName?: string | null;
  heldAt: string | null;
  releasedAt: string | null;
}

export interface EarningsCurrencyTotals { currency: string; held: Money; released: Money; refunded: Money; /** Only when something was withheld (IYZICO-CONTRACT 9.1). */ totalWithholdingTax?: Money | null }

export interface PartnerEarnings {
  /** Only present when exactly one currency exists (backward compatibility). Totals are per currency. */
  currency?: string | null;
  totalsByCurrency: EarningsCurrencyTotals[];
  /** Row currency is not in the contract, so rows are shown with the single currency when it is known. */
  items: EarningsRow[];
}

function qs(params: Record<string, string | number | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export const partnerApi = {
  members: (organizationId: string) =>
    api.get<TeamMember[]>(`/api/organizations/${enc(organizationId)}/members`),
  orders: (organizationId: string, f: { status?: string; from?: string; to?: string; page?: number; size?: number }) =>
    api.get<PartnerOrderPage>(`/api/partner/organizations/${enc(organizationId)}/order-items${qs(f)}`),
  earnings: (organizationId: string, f: { from?: string; to?: string; hotelId?: string }) =>
    api.get<PartnerEarnings>(`/api/partner/organizations/${enc(organizationId)}/earnings${qs(f)}`),
  // partner payouts (PAYOUT-CONTRACT.md sec. 6.1)
  payoutBalance: (organizationId: string) =>
    api.get<PartnerPayoutBalance>(`/api/partner/organizations/${enc(organizationId)}/payouts/balance`),
  payouts: (organizationId: string, f: { status?: string; page?: number; size?: number } = {}) =>
    api.get<PartnerPayoutPage>(`/api/partner/organizations/${enc(organizationId)}/payouts${qs(f)}`),
  requestPayout: (organizationId: string, body: { currency: string; amount: number }, idempotencyKey: string) =>
    api.post<PartnerPayout>(`/api/partner/organizations/${enc(organizationId)}/payouts`, body, { 'Idempotency-Key': idempotencyKey }),
  cancelPayout: (organizationId: string, payoutId: string) =>
    api.post<PartnerPayout>(`/api/partner/organizations/${enc(organizationId)}/payouts/${enc(payoutId)}/cancel`, {}),
  bankAccount: (organizationId: string) =>
    api.get<PartnerBankAccount>(`/api/partner/organizations/${enc(organizationId)}/bank-account`),
  saveBankAccount: (organizationId: string, body: { accountHolderName: string; iban: string }) =>
    api.put<PartnerBankAccount>(`/api/partner/organizations/${enc(organizationId)}/bank-account`, body),
  deleteBankAccount: (organizationId: string) =>
    api.del(`/api/partner/organizations/${enc(organizationId)}/bank-account`),
  // organizations and memberships
  myMemberships: () => api.get<Membership[]>('/api/me/memberships'),
  createOrganization: (body: CreateOrganizationRequest) =>
    api.post<Organization>('/api/organizations', body),
  grantRole: (organizationId: string, body: RoleGrantRequest) =>
    api.post<RoleGrantResult>(`/api/organizations/${enc(organizationId)}/role-grants`, body),
  revokeRole: (organizationId: string, grantId: string) =>
    api.del(`/api/organizations/${enc(organizationId)}/role-grants/${enc(grantId)}`),

  // hotels
  hotelsByOrganization: (organizationId: string) =>
    api.get<PartnerHotel[]>(`/api/hotels?organizationId=${enc(organizationId)}`),
  hotel: (hotelId: string) => api.get<PartnerHotel>(`/api/hotels/${enc(hotelId)}`),
  createHotel: (body: HotelRequest) => api.post<PartnerHotel>('/api/hotels', body),
  updateHotel: (hotelId: string, body: HotelRequest) => api.put<PartnerHotel>(`/api/hotels/${enc(hotelId)}`, body),

  // publication workflow (contract 4.1, 4.2)
  submitPublication: (hotelId: string, body: PublicationSubmitRequest) =>
    api.post<PublicationRequestCreated>(`/api/hotels/${enc(hotelId)}/publication-requests`, body),
  publicationRequests: (hotelId: string) =>
    api.get<PublicationRequestSummary[]>(`/api/hotels/${enc(hotelId)}/publication-requests`),
  withdrawPublication: (hotelId: string, requestId: string) =>
    api.post<PublicationRequestCreated>(`/api/hotels/${enc(hotelId)}/publication-requests/${enc(requestId)}/withdraw`, {}),
  getContent: (hotelId: string) => api.get<HotelContentView>(`/api/hotels/${enc(hotelId)}/content`),
  patchContent: (hotelId: string, body: { expectedVersion: number; content: Partial<HotelContent> }) =>
    api.patch<ContentRevision>(`/api/hotels/${enc(hotelId)}/content`, body),
  archiveHotel: (hotelId: string, reason: string) =>
    api.post<PartnerHotel>(`/api/hotels/${enc(hotelId)}/archive`, { reason }),

  // room types (includeInactive=true lists deactivated ones too, so they can be re-activated;
  // the backend requires ROOM_MANAGE permission for it, which partner users have)
  roomTypes: (hotelId: string, includeInactive = false) =>
    api.get<RoomType[]>(`/api/hotels/${enc(hotelId)}/room-types${includeInactive ? '?includeInactive=true' : ''}`),
  createRoomType: (hotelId: string, body: RoomTypeCreateRequest) =>
    api.post<RoomType>(`/api/hotels/${enc(hotelId)}/room-types`, body),
  updateRoomType: (hotelId: string, roomTypeId: string, body: RoomTypeUpdateRequest) =>
    api.patch<RoomType>(`/api/hotels/${enc(hotelId)}/room-types/${enc(roomTypeId)}`, body),

  // rate plans
  ratePlans: (hotelId: string, includeInactive = false) =>
    api.get<RatePlan[]>(`/api/hotels/${enc(hotelId)}/rate-plans${includeInactive ? '?includeInactive=true' : ''}`),
  createRatePlan: (hotelId: string, body: RatePlanCreateRequest) =>
    api.post<RatePlan>(`/api/hotels/${enc(hotelId)}/rate-plans`, body),
  updateRatePlan: (hotelId: string, ratePlanId: string, body: RatePlanUpdateRequest) =>
    api.patch<RatePlan>(`/api/hotels/${enc(hotelId)}/rate-plans/${enc(ratePlanId)}`, body),

  // inventory calendar (inclusive from, to)
  inventory: (hotelId: string, from: IsoDate, to: IsoDate, roomTypeId?: string) =>
    api.get<DailyInventory[]>(
      `/api/hotels/${enc(hotelId)}/inventory?from=${enc(from)}&to=${enc(to)}` +
        (roomTypeId ? `&roomTypeId=${enc(roomTypeId)}` : ''),
    ),
  updateInventory: (hotelId: string, items: InventoryUpdateItem[], reason?: string) =>
    api.put<DailyInventory[]>(`/api/hotels/${enc(hotelId)}/inventory`, { reason, items }),

  // rates calendar
  rates: (hotelId: string, from: IsoDate, to: IsoDate, roomTypeId?: string, ratePlanId?: string) =>
    api.get<DailyRate[]>(
      `/api/hotels/${enc(hotelId)}/rates?from=${enc(from)}&to=${enc(to)}` +
        (roomTypeId ? `&roomTypeId=${enc(roomTypeId)}` : '') +
        (ratePlanId ? `&ratePlanId=${enc(ratePlanId)}` : ''),
    ),
  updateRates: (hotelId: string, items: RateUpdateItem[]) =>
    api.put<DailyRate[]>(`/api/hotels/${enc(hotelId)}/rates`, { items }),
  rateCurrency: (hotelId: string) =>
    api.get<{ currency: string } | null>(`/api/hotels/${enc(hotelId)}/rates/currency`),

  // hotel automation (rolling inventory and rate rules)
  automation: (hotelId: string) =>
    api.get<AutomationOverview>(`/api/hotels/${enc(hotelId)}/automation`),
  saveInventoryRule: (hotelId: string, roomTypeId: string, body: InventoryRuleRequest) =>
    api.put<{ rule: InventoryRule; summary: AutomationSummary }>(
      `/api/hotels/${enc(hotelId)}/automation/inventory-rules/${enc(roomTypeId)}`, body),
  createRateRule: (hotelId: string, body: RateRuleRequest) =>
    api.post<{ rule: RateRule; summary: AutomationSummary }>(`/api/hotels/${enc(hotelId)}/automation/rate-rules`, body),
  updateRateRule: (hotelId: string, ruleId: string, body: RateRuleRequest) =>
    api.put<{ rule: RateRule; summary: AutomationSummary }>(
      `/api/hotels/${enc(hotelId)}/automation/rate-rules/${enc(ruleId)}`, body),
  deleteRateRule: (hotelId: string, ruleId: string) =>
    api.del(`/api/hotels/${enc(hotelId)}/automation/rate-rules/${enc(ruleId)}`),
  applyAutomation: (hotelId: string) =>
    api.post<AutomationSummary>(`/api/hotels/${enc(hotelId)}/automation/apply`, {}),
  resetAutomation: (hotelId: string, body: { roomTypeId?: string | null; from: IsoDate; to: IsoDate }) =>
    api.post<AutomationSummary>(`/api/hotels/${enc(hotelId)}/automation/reset`, body),

  // orders (self-service: the caller's own orders)
  myOrders: () => api.get<Order[]>('/api/orders'),
  order: (orderId: string) => api.get<Order>(`/api/orders/${enc(orderId)}`),
};

// ---------- display helpers (pure) ----------

/** True when a partnerApi call failed because someone else saved the same record first (HTTP 409 optimistic lock). */
export function isVersionConflict(err: unknown): boolean {
  return err instanceof ApiError && err.status === 409 && err.code === 'CONCURRENT_MODIFICATION';
}

/** Turkish text for a failed team invite: an unknown e-mail (404) gets guidance instead of the raw backend text (F56). */
export function teamInviteErrorMessage(err: unknown): string {
  if (err instanceof ApiError && err.status === 404) {
    return 'Bu e-posta ile kayıtlı bir Waylo hesabı yok. Kişiden önce Waylo\'ya kayıt olmasını ve e-postasını doğrulamasını isteyin.';
  }
  // auth-service RoleGrantService texts are English; the known 409s get Turkish text, anything else passes through.
  if (err instanceof ApiError && err.status === 409) {
    if (/already exists/i.test(err.message)) return 'Bu kişi bu otelde zaten bu role sahip.';
    if (/membership is not active/i.test(err.message)) return 'Bu kişinin işletme üyeliği pasif. Önce üyeliği yeniden etkinleştirin.';
    if (/organization is not active/i.test(err.message)) return 'İşletme aktif değil, rol verilemez.';
  }
  return partnerErrorMessage(err, 'Rol verilemedi');
}

/**
 * Turns a failed partnerApi call into a Turkish message for the user. Optimistic-lock conflicts
 * (someone else saved the same record first) get an actionable explanation instead of the raw
 * backend text.
 */
export function partnerErrorMessage(err: unknown, fallback: string): string {
  if (isVersionConflict(err)) {
    return 'Bu kayıt siz düzenlerken başka biri tarafından değiştirildi. Güncel bilgiler yüklendi, tekrar deneyin.';
  }
  if (err instanceof ApiError && err.status === 403) return 'Bu işlem için yetkiniz yok.';
  return (err instanceof Error && err.message) || fallback;
}

/** Page-level load error: a 403 names the user's role ("Bu bolum icin yetkiniz yok ..."), other errors pass through. */
export function sectionErrorMessage(err: unknown, roles: RoleGrant[] | undefined, fallback: string): string {
  if (err instanceof ApiError && err.status === 403) {
    const order: PartnerRole[] = ['ORGANIZATION_OWNER', 'HOTEL_OWNER', 'HOTEL_MANAGER', 'HOTEL_STAFF'];
    const top = order.find(r => roles?.some(g => g.role === r));
    return top
      ? `Bu bölüm için yetkiniz yok (rolünüz: ${ROLE_LABEL[top]}). İşletme sahibinden yetki isteyin.`
      : 'Bu bölüm için yetkiniz yok. İşletme sahibinden yetki isteyin.';
  }
  return partnerErrorMessage(err, fallback);
}

export const PUBLICATION_STATUS_LABEL: Record<PublicationStatus, string> = {
  DRAFT: 'Taslak',
  SUBMITTED: 'İncelemede',
  APPROVED: 'Onaylandı, yayın bekliyor',
  PUBLISHED: 'Yayında',
  REJECTED: 'Reddedildi',
  SUSPENDED: 'Askıya alındı',
  ARCHIVED: 'Arşivlendi',
};

export const PUBLICATION_STATUS_TONE: Record<PublicationStatus, 'success' | 'warning' | 'error' | 'neutral'> = {
  DRAFT: 'neutral',
  SUBMITTED: 'warning',
  APPROVED: 'warning',
  PUBLISHED: 'success',
  REJECTED: 'error',
  SUSPENDED: 'error',
  ARCHIVED: 'neutral',
};

export const REVISION_STATUS_LABEL: Record<RevisionStatus, string> = {
  DRAFT: 'Taslak değişiklik',
  SUBMITTED: 'İncelemede',
  APPLIED: 'Uygulandı',
  REJECTED: 'Reddedildi',
  SUPERSEDED: 'Yenisiyle değişti',
};

/** Hint under a PENDING organization card, per business type (F62: a car or bus org must not be told to add hotels). */
export function pendingOrganizationHint(businessType: BusinessType | null | undefined): string {
  const base = 'Onay bekleniyor. Platform ekibi işletmenizi inceler.';
  if (businessType === 'CAR_RENTAL') return `${base} Bu sırada belgelerinizi, şubelerinizi ve araçlarınızı girebilirsiniz; onaydan önce müşterilere gösterilmez.`;
  if (businessType === 'BUS') return `${base} Bu sırada belgelerinizi, otobüslerinizi ve seferlerinizi girebilirsiniz; onaydan önce müşterilere gösterilmez.`;
  if (businessType === 'TRAVEL_AGENCY') return `${base} Bu sırada belgelerinizi ve turlarınızı girebilirsiniz; onaydan önce müşterilere gösterilmez.`;
  return `${base} Bu sırada otel ve fiyat girebilirsiniz, ancak onaydan önce müşterilere gösterilmez.`;
}

/** HOTEL_MANAGE holders: organization owner, or owner/manager granted on this very hotel (HOTEL_STAFF cannot). */
export function canManageHotel(roles: RoleGrant[], hotelId: string): boolean {
  return roles.some(r =>
    r.role === 'ORGANIZATION_OWNER' ||
    ((r.role === 'HOTEL_OWNER' || r.role === 'HOTEL_MANAGER') && r.scopeType === 'HOTEL' && r.scopeId === hotelId));
}

/** Why the "Yayın için gönder" button must be disabled, or null when submitting is allowed. */
export function submitBlockReason(orgStatus: OrganizationStatus | undefined, canManage: boolean): string | null {
  if (!canManage) return 'Yayın için göndermek otel yönetim yetkisi gerektirir.';
  if (orgStatus !== 'ACTIVE') return 'İşletmeniz platform tarafından onaylanmadan otel yayın için gönderilemez.';
  return null;
}

/** Only the fields that differ from the base, so PATCH carries a minimal partial content. */
export function contentDiff(base: HotelContent, next: HotelContent): Partial<HotelContent> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(next) as Array<keyof HotelContent>) {
    if ((base[k] ?? null) !== (next[k] ?? null)) out[k] = next[k];
  }
  return out as Partial<HotelContent>;
}

export function isErrorCode(err: unknown, status: number, code: string): boolean {
  return err instanceof ApiError && err.status === status && err.code === code;
}

export const ORGANIZATION_STATUS_LABEL: Record<OrganizationStatus, string> = {
  PENDING: 'Onay bekliyor',
  ACTIVE: 'Aktif',
  SUSPENDED: 'Askıda',
  ARCHIVED: 'Arşivlendi',
};

export const ROLE_LABEL: Record<PartnerRole, string> = {
  ORGANIZATION_OWNER: 'İşletme sahibi',
  HOTEL_OWNER: 'Otel sahibi',
  HOTEL_MANAGER: 'Otel yöneticisi',
  HOTEL_STAFF: 'Otel personeli',
  ORGANIZATION_STAFF: 'Çalışan',
};

export const ORDER_STATUS_LABEL: Record<PartnerOrderStatus, string> = {
  PENDING: 'Beklemede',
  CONFIRMED: 'Onaylandı',
  CANCELLED: 'İptal',
  FAILED: 'Başarısız',
};

export const VOUCHER_STATUS_LABEL: Record<VoucherStatus, string> = {
  ACTIVE: 'Kullanılmadı',
  REDEEMED: 'Kullanıldı',
  VOID: 'Geçersiz',
  NO_SHOW: 'Gelmedi',
};

export const ESCROW_STATE_LABEL: Record<EscrowState, string> = {
  HELD: 'Bekletiliyor',
  RELEASED: 'Serbest bırakıldı',
  REFUNDED: 'İade edildi',
};

export const MEAL_PLAN_LABEL: Record<MealPlan, string> = {
  ROOM_ONLY: 'Sadece oda',
  BREAKFAST: 'Kahvaltı dahil',
  HALF_BOARD: 'Yarım pansiyon',
  FULL_BOARD: 'Tam pansiyon',
  ALL_INCLUSIVE: 'Her şey dahil',
};

export const CANCELLATION_POLICY_LABEL: Record<CancellationPolicy, string> = {
  FREE_CANCELLATION: 'Ücretsiz iptal',
  NON_REFUNDABLE: 'İade edilemez',
};

// ---------- partner payouts (PAYOUT-CONTRACT.md sec. 4, 6) ----------

/** The contract shows money as strings, existing DTOs use numbers: accept both. */
export type Amount = number | string;

export type PayoutStatus = 'REQUESTED' | 'APPROVED' | 'PROCESSING' | 'PAID' | 'FAILED' | 'CANCELLED';
export type BankAccountStatus = 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED' | 'DISABLED';
export type PayoutBlockedReason =
  | 'NO_BANK_ACCOUNT' | 'BANK_NOT_VERIFIED' | 'BELOW_MINIMUM' | 'OPEN_PAYOUT' | 'NEGATIVE_BALANCE'
  | 'CURRENCY_NOT_SUPPORTED' | 'NOT_OWNER' | 'ORGANIZATION_NOT_ACTIVE';

export interface PayoutCurrencyBalance {
  currency: string;
  payable: Amount;
  releasedNotYetPayable: Amount;
  /** ESTIMATED: still in escrow and may be refunded. Never part of payable. */
  held: Amount;
  reserved: Amount;
  paidTotal: Amount;
  owed: Amount;
  minimumPayout: Amount;
  canRequest: boolean;
  blockedReason: PayoutBlockedReason | null;
}

export interface PartnerPayoutBalance {
  organizationId: string;
  holdbackDays: number;
  balances: PayoutCurrencyBalance[];
  bankAccount: { status: BankAccountStatus; maskedIban: string } | null;
}

export interface PartnerPayout {
  id: string;
  organizationId: string;
  currency: string;
  amount: Amount;
  status: PayoutStatus;
  maskedIban: string;
  accountHolderName: string;
  requestedAt: string;
  approvedAt: string | null;
  processingAt: string | null;
  paidAt: string | null;
  paymentReference: string | null;
  failureReason: string | null;
  cancelReason: string | null;
  cancelledByType: 'PARTNER' | 'ADMIN' | null;
  version: number;
}
export interface PartnerPayoutPage { items: PartnerPayout[]; page: number; size: number; total: number }

export interface PartnerBankAccount {
  id: string;
  accountHolderName: string;
  ibanLast4: string;
  maskedIban: string;
  status: BankAccountStatus;
  verifiedAt: string | null;
  rejectReason: string | null;
  updatedAt: string;
  version: number;
}

export const PAYOUT_STATUS_LABEL: Record<PayoutStatus, string> = {
  REQUESTED: 'Talep edildi',
  APPROVED: 'Onaylandı',
  PROCESSING: 'İşleniyor',
  PAID: 'Ödendi',
  FAILED: 'Başarısız',
  CANCELLED: 'İptal edildi',
};

export const PAYOUT_STATUS_TONE: Record<PayoutStatus, 'success' | 'warning' | 'error' | 'neutral'> = {
  REQUESTED: 'warning',
  APPROVED: 'warning',
  PROCESSING: 'warning',
  PAID: 'success',
  FAILED: 'error',
  CANCELLED: 'neutral',
};

export const BANK_STATUS_LABEL: Record<BankAccountStatus, string> = {
  PENDING_VERIFICATION: 'Onay bekliyor',
  VERIFIED: 'Onaylı',
  REJECTED: 'Reddedildi',
  DISABLED: 'Devre dışı',
};

export const BANK_STATUS_TONE: Record<BankAccountStatus, 'success' | 'warning' | 'error' | 'neutral'> = {
  PENDING_VERIFICATION: 'warning',
  VERIFIED: 'success',
  REJECTED: 'error',
  DISABLED: 'neutral',
};

export const PAYOUT_BLOCKED_LABEL: Record<PayoutBlockedReason, string> = {
  NO_BANK_ACCOUNT: 'Önce bir banka hesabı ekleyin.',
  BANK_NOT_VERIFIED: 'Banka hesabınız henüz onaylanmadı.',
  BELOW_MINIMUM: 'Bakiye asgari ödeme tutarının altında.',
  OPEN_PAYOUT: 'Bu para birimi için devam eden bir ödeme talebi var.',
  NEGATIVE_BALANCE: 'Borcunuz var. Yeni kazançlar borcu kapatana kadar ödeme talep edilemez.',
  CURRENCY_NOT_SUPPORTED: 'Bu para birimi için ödeme yapılmıyor.',
  NOT_OWNER: 'Ödeme talebini yalnızca işletme sahibi yapabilir.',
  ORGANIZATION_NOT_ACTIVE: 'İşletmeniz aktif olmadığı için ödeme talep edilemez.',
};

/** Turkish text per backend error code (PAYOUT-CONTRACT.md sec. 6.3). */
export const PAYOUT_ERROR_LABEL: Record<string, string> = {
  INVALID_IBAN: 'IBAN geçersiz. Geçerli bir TR IBAN girin.',
  PAYOUT_OWNER_ONLY: 'Bu işlemi yalnızca işletme sahibi yapabilir.',
  INVALID_STATE_TRANSITION: 'Ödeme bu durumda bu işlem için uygun değil. Sayfayı yenileyin.',
  VERSION_CONFLICT: 'Kayıt başka biri tarafından değiştirildi. Sayfayı yenileyip tekrar deneyin.',
  OPEN_PAYOUT_EXISTS: 'Bu para birimi için devam eden bir ödeme var.',
  IDEMPOTENCY_KEY_REUSED: 'Bu talep anahtarı farklı bir tutarla kullanılmış. Formu kapatıp yeniden açın.',
  IBAN_ALREADY_IN_USE: 'Bu IBAN başka bir hesapta kullanılıyor.',
  BANK_ACCOUNT_CHANGED: 'Banka hesabı talepten sonra değişti. Talebi iptal edip yeniden oluşturun.',
  ORGANIZATION_NOT_ACTIVE: 'İşletme aktif değil.',
  PAYMENT_REFERENCE_IN_USE: 'Bu banka referansı başka bir ödemede kullanılmış.',
  PAID_AT_BEFORE_REQUEST: 'Ödeme tarihi talep tarihinden önce olamaz.',
  INSUFFICIENT_PAYABLE_BALANCE: 'Tutar çekilebilir bakiyeyi aşıyor.',
  PAYOUT_BELOW_MINIMUM: 'Tutar asgari ödeme tutarının altında.',
  PAYOUT_CURRENCY_NOT_SUPPORTED: 'Bu para birimi için ödeme yapılmıyor.',
  BANK_ACCOUNT_REQUIRED: 'Önce bir banka hesabı ekleyin.',
  BANK_ACCOUNT_NOT_VERIFIED: 'Banka hesabı henüz onaylanmadı.',
  DEPENDENCY_UNAVAILABLE: 'Servis geçici olarak kullanılamıyor, biraz sonra tekrar deneyin.',
  ACCESS_DENIED: 'Bu işlem için yetkiniz yok.',
};

export function isPayoutVersionConflict(err: unknown): boolean {
  return err instanceof ApiError && err.status === 409 && err.code === 'VERSION_CONFLICT';
}

/**
 * Checks an optional admin "paid at" value (F53): it may not be in the future and not before the partner's request,
 * because a transfer cannot happen before it was asked for. Null when acceptable or empty.
 */
export function paidAtProblem(paidAt: Date | null, requestedAt: string | null, now: Date = new Date()): string | null {
  if (!paidAt) return null;
  if (Number.isNaN(paidAt.getTime())) return 'Geçersiz tarih.';
  if (paidAt.getTime() > now.getTime()) return 'Ödeme tarihi gelecekte olamaz.';
  const req = requestedAt ? new Date(requestedAt) : null;
  // datetime-local has minute precision: the request minute itself is allowed.
  if (req && !Number.isNaN(req.getTime()) && paidAt.getTime() < Math.floor(req.getTime() / 60000) * 60000) {
    return 'Ödeme tarihi talep tarihinden önce olamaz.';
  }
  return null;
}

/** Turkish message for a failed payout call: by error code first, then backend text, then fallback. */
export function payoutErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.code && PAYOUT_ERROR_LABEL[err.code]) return PAYOUT_ERROR_LABEL[err.code];
  return partnerErrorMessage(err, fallback);
}

/** Numeric value of a money field that may arrive as number or decimal string. */
export function toAmount(v: Amount | null | undefined): number {
  if (v == null) return 0;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Strips spaces and hyphens, uppercases. */
export function normalizeIban(raw: string): string {
  return raw.replace(/[\s-]/g, '').toUpperCase();
}

/** Turkish IBAN: TR + 24 digits and ISO 13616 mod-97 check. The server stays authoritative. */
export function isValidTrIban(raw: string): boolean {
  const iban = normalizeIban(raw);
  if (!/^TR[0-9]{24}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    const digits = code >= 65 ? String(code - 55) : ch;
    for (const d of digits) remainder = (remainder * 10 + (d.charCodeAt(0) - 48)) % 97;
  }
  return remainder === 1;
}

export const IBAN_SHAPE_ERROR = 'IBAN TR ile başlamalı ve 24 rakam içermeli (toplam 26 karakter).';
export const IBAN_CHECKSUM_ERROR = "IBAN kontrol hanesi tutmuyor. Lütfen IBAN'ı kontrol edin.";

/** Null when the IBAN is valid (or empty), otherwise a Turkish message that says whether shape or checksum is wrong. */
export function ibanProblem(raw: string): string | null {
  const iban = normalizeIban(raw);
  if (!iban) return null;
  if (!/^TR[0-9]{24}$/.test(iban)) return IBAN_SHAPE_ERROR;
  return isValidTrIban(raw) ? null : IBAN_CHECKSUM_ERROR;
}

/** Same format as the backend IbanMask: check digits and middle never shown, last 2 digits only. */
export function maskIbanFromLast4(last4: string): string {
  return `TR** **** **** **** **** **${last4.slice(2)}`;
}

/** Groups a normalized IBAN in blocks of four for display (only used on the admin reveal). */
export function formatIbanGroups(iban: string): string {
  return normalizeIban(iban).replace(/(.{4})/g, '$1 ').trim();
}

/** Parses "1.000,50", "1000.5" style input to a number with max 2 decimals, or null. */
export function parseAmountInput(input: string): number | null {
  const t = input.trim().replace(/\s/g, '');
  if (!t) return null;
  let norm = t;
  if (t.includes(',')) norm = t.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(norm)) return null;
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

/** Client-side amount check for a payout request. Returns a Turkish error or null when acceptable. */
export function validatePayoutAmount(input: string, payable: Amount, minimum: Amount): string | null {
  const value = parseAmountInput(input);
  if (value == null) return 'Geçerli bir tutar girin (en fazla 2 ondalık).';
  if (value <= 0) return 'Tutar sıfırdan büyük olmalı.';
  if (value > 10000000) return 'Tutar en fazla 10.000.000 olabilir.';
  const min = toAmount(minimum);
  if (Math.round(value * 100) < Math.round(min * 100)) return `Asgari ödeme tutarı ${min.toFixed(2)}.`;
  if (Math.round(value * 100) > Math.round(toAmount(payable) * 100)) return 'Tutar çekilebilir bakiyeyi aşıyor.';
  return null;
}

// ---------- stay operations (RM-29) ----------

export interface StayOperationResult {
  orderItemId: string;
  voucherStatus: VoucherStatus;
  checkedOutAt: string | null;
  version: number;
}

/** Records the hotel check-out of a REDEEMED order item. 409 INVALID_STATE_TRANSITION / VERSION_CONFLICT on bad state. */
export const checkOutOrderItem = (organizationId: string, orderItemId: string, expectedVersion: number) =>
  api.post<StayOperationResult>(
    `/api/partner/organizations/${encodeURIComponent(organizationId)}/order-items/${encodeURIComponent(orderItemId)}/check-out`,
    { expectedVersion });

export function checkOutErrorMessage(err: unknown): string {
  if (err instanceof ApiError && err.status === 409) {
    return 'Check-out yapılamadı: konaklama kaydı bu işlem için uygun durumda değil veya başka biri tarafından değiştirildi. Liste yenilendi.';
  }
  return partnerErrorMessage(err, 'Check-out yapılamadı');
}

// ---------- hotel photos (hotel-service V11, contract sec. 5) ----------

export const HOTEL_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const HOTEL_PHOTO_MAX_COUNT = 20;
export const HOTEL_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const HOTEL_PHOTO_MIN_WIDTH = 800;
export const HOTEL_PHOTO_MIN_HEIGHT = 600;

export type MediaReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface HotelMediaItem {
  id: string;
  hotelId: string;
  caption: string | null;
  sortOrder: number;
  rightsSource: string;
  rightsNote: string | null;
  contentType: string;
  sizeBytes: number;
  width: number;
  height: number;
  scanStatus: 'PENDING' | 'CLEAN' | 'REJECTED';
  reviewStatus: MediaReviewStatus;
  reviewReason: string | null;
  createdAt: string;
}

export const MEDIA_STATUS_LABEL: Record<MediaReviewStatus, string> = {
  PENDING: 'İncelemede',
  APPROVED: 'Onaylandı',
  REJECTED: 'Reddedildi',
};
export const MEDIA_STATUS_TONE: Record<MediaReviewStatus, 'success' | 'warning' | 'error'> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
};

/** Client side pre-check (the server re-validates by magic bytes). Returns an error text or null. */
export function validatePhotoFile(file: { type: string; size: number }, existingCount: number): string | null {
  if (existingCount >= HOTEL_PHOTO_MAX_COUNT) return `En fazla ${HOTEL_PHOTO_MAX_COUNT} fotoğraf yüklenebilir`;
  if (!(HOTEL_PHOTO_TYPES as readonly string[]).includes(file.type)) return 'Yalnızca JPEG, PNG veya WebP yüklenebilir';
  if (file.size <= 0) return 'Dosya boş';
  if (file.size > HOTEL_PHOTO_MAX_BYTES) return 'Dosya 5 MB sınırını aşıyor';
  return null;
}

/** Returns the ids after moving one item by delta positions, clamped. Same array when nothing changes. */
export function moveId(ids: string[], id: string, delta: number): string[] {
  const from = ids.indexOf(id);
  if (from < 0) return ids;
  const to = Math.max(0, Math.min(ids.length - 1, from + delta));
  if (to === from) return ids;
  const next = ids.slice();
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

function mediaAuthHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? (sessionStorage.getItem('waylo_token') ?? localStorage.getItem('waylo_token')) : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}
const mediaBase = () => process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

export const hotelMediaApi = {
  list: (hotelId: string) => api.get<HotelMediaItem[]>(`/api/hotels/${enc(hotelId)}/media/mine`),
  /** Multipart: no JSON Content-Type, the browser sets the boundary. */
  upload: async (hotelId: string, file: File, caption: string): Promise<HotelMediaItem> => {
    const fd = new FormData();
    fd.append('file', file);
    if (caption.trim()) fd.append('caption', caption.trim());
    const res = await fetch(`${mediaBase()}/api/hotels/${enc(hotelId)}/media`, { method: 'POST', body: fd, headers: mediaAuthHeaders() });
    const body = await res.json().catch(() => null) as { data?: HotelMediaItem; message?: string; error?: string } | null;
    if (!res.ok || !body?.data) throw new ApiError(body?.message || 'Fotoğraf yüklenemedi', res.status, body?.error ?? null);
    return body.data;
  },
  caption: (hotelId: string, mediaId: string, caption: string) =>
    api.patch<HotelMediaItem>(`/api/hotels/${enc(hotelId)}/media/${enc(mediaId)}`, { caption }),
  reorder: (hotelId: string, ids: string[]) =>
    api.put<HotelMediaItem[]>(`/api/hotels/${enc(hotelId)}/media/order`, { ids }),
  remove: (hotelId: string, mediaId: string) => api.del(`/api/hotels/${enc(hotelId)}/media/${enc(mediaId)}`),
  /** Own photo bytes (any review state) as an object URL source. */
  file: async (hotelId: string, mediaId: string): Promise<Blob> => {
    const res = await fetch(`${mediaBase()}/api/hotels/${enc(hotelId)}/media/${enc(mediaId)}/file`, { headers: mediaAuthHeaders() });
    if (!res.ok) throw new ApiError('Fotoğraf yüklenemedi', res.status, null);
    return res.blob();
  },
};

// ---------- photos attached to a publication request (media phase 3) ----------

export const MAX_REQUEST_MEDIA = 20;

/** Ids of the non-deleted PENDING photos, in display order. */
export function pendingPhotoIds(items: Array<{ id: string; sortOrder: number; reviewStatus: MediaReviewStatus; deleted?: boolean; deletedAt?: string | null }>): string[] {
  return items
    .filter(i => i.reviewStatus === 'PENDING' && !i.deleted && !i.deletedAt)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(i => i.id);
}

/** Turkish text for the photo related submit errors; other errors fall through to partnerErrorMessage. */
export function publicationMediaErrorMessage(err: unknown, fallback: string): string {
  if (isErrorCode(err, 404, 'MEDIA_NOT_FOUND')) {
    return 'Seçilen fotoğraflardan biri bulunamadı. Fotoğraf listesi yenilendi, tekrar deneyin.';
  }
  if (isErrorCode(err, 409, 'MEDIA_NOT_PENDING')) {
    return 'Seçilen fotoğraflardan biri artık incelemede değil. Fotoğraf listesi yenilendi, tekrar deneyin.';
  }
  return partnerErrorMessage(err, fallback);
}

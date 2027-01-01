/** Typed wrappers for the platform-admin endpoints (all ADMIN-only on the backend). */
import { api } from './api';
import type { Airport, Flight } from './types';
import type { Amount, BankAccountStatus, PartnerPayout, PartnerPayoutBalance, PayoutCurrencyBalance, PayoutStatus, HotelContent, PublicationRequestKind, PublicationRequestStatus, PublicationStatus } from './partner';

const enc = encodeURIComponent;

export interface FlightListParams { page?: number; size?: number; upcoming?: boolean; status?: string; from?: string; to?: string; flightNumber?: string }
export interface FlightPage { data: Flight[]; total: number }

/** One page of flights; total comes from X-Total-Count and falls back to the page length when the header is absent. */
async function flightsWithTotal(p: FlightListParams): Promise<FlightPage> {
  const q = new URLSearchParams();
  if (p.page) q.set('page', String(p.page));
  if (p.size) q.set('size', String(p.size));
  if (p.upcoming) q.set('upcoming', 'true');
  if (p.status) q.set('status', p.status);
  if (p.from) q.set('from', p.from);
  if (p.to) q.set('to', p.to);
  if (p.flightNumber?.trim()) q.set('flightNumber', p.flightNumber.trim());
  const qs = q.toString();
  const { body, total } = await api.getWithTotal<Flight>(`/api/flights${qs ? `?${qs}` : ''}`);
  const data = body?.data ?? [];
  return { data, total: total ?? data.length };
}

export type OrgStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
/** createdAt and owner are not in the auth-service OrganizationResponse yet: shown only when the API sends them. */
export interface AdminOrganization {
  id: string; name: string; status: OrgStatus;
  businessType?: 'HOTEL' | 'CAR_RENTAL' | 'BUS' | 'TRAVEL_AGENCY' | null; legalType?: 'COMPANY' | 'INDIVIDUAL' | null;
  createdAt?: string | null; ownerName?: string | null; ownerEmail?: string | null;
  contactName?: string | null; contactTitle?: string | null; contactPhone?: string | null; submittedAt?: string | null;
  /** Last admin decision (PERSONA-FIXES-CONTRACT 5.2, 5.7): reason of a return or suspension, who and when. */
  statusReason?: string | null; statusChangedBy?: string | null; statusChangedAt?: string | null;
}
/** Filter of the admin list: DRAFT lists PENDING organizations whose application was not sent (or was returned), ALL every non archived one. */
export type OrgFilter = OrgStatus | 'DRAFT' | 'ALL';
export interface AdminUser { id: string; email: string; fullName: string; role: 'USER' | 'ADMIN'; verified: boolean; deletedAt?: string | null }

export interface AirportRequest {
  iataCode: string; name: string; city: string; country: string; timezone: string;
  latitude: number | null; longitude: number | null;
}
export interface FlightRequest {
  flightNumber: string; departureAirportCode: string; arrivalAirportCode: string;
  airline: string; departureTime: string; arrivalTime: string;
}
export interface BulkSeatRequest {
  flightNumber: string; seatType: SeatType; price: number; fromRow: number; toRow: number; letters: string;
}
export type SeatType = 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST';
export const SEAT_TYPES: SeatType[] = ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'];

export interface AdminOrderItem {
  id: string; vertical: 'HOTEL' | 'CAR' | 'FLIGHT' | 'BUS' | 'TOUR'; description: string; netAmount: number;
  promoCode: string | null; cancelOutcome: string | null; refundAmount: number | null;
  supplierOrganizationId?: string | null;
}
export interface AdminOrder {
  id: string; customerId: string; status: string; paymentState: 'UNPAID' | 'PAID' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
  currency: string; totalAmount: number; createdAt: string; items: AdminOrderItem[];
}
export interface AdminOrderPage { items: AdminOrder[]; page: number; size: number; total: number }
/** customerIds: comma list (max 100), code: 8 hex characters of the order id (PERSONA-FIXES-CONTRACT 5.6). */
export interface AdminOrderFilter { status?: string; vertical?: string; from?: string; to?: string; customerIds?: string; code?: string; page?: number; size?: number }

export function adminOrdersQuery(f: AdminOrderFilter): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '') q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : '';
}

// ---------- hotel publication review (contract 4.3) ----------

export interface HotelPublicationItem {
  requestId: string;
  hotelId: string;
  hotelName: string;
  organizationId: string;
  kind: PublicationRequestKind;
  status: PublicationRequestStatus;
  submittedBy: string;
  submittedAt: string;
  note: string | null;
  hotelPublicationStatus: PublicationStatus;
  version: number;
  mediaCount?: number;
}
export interface HotelPublicationPage { items: HotelPublicationItem[]; page: number; size: number; total: number }
export interface PublicationDiffEntry { field: string; from: unknown; to: unknown }
export interface PublicationDecisionRow {
  decision: string; fromStatus: string | null; toStatus: string; actorRole: string; reason: string | null; createdAt: string;
}
export interface HotelPublicationDetail extends HotelPublicationItem {
  hotel: HotelContent & { id?: string; active?: boolean };
  revision: { id?: string; revisionNo?: number; content: HotelContent } | null;
  diff: PublicationDiffEntry[];
  decisions: PublicationDecisionRow[];
  media: import('./partner').HotelMediaItem[];
}

/** Wire shape of GET /api/admin/hotel-publications/{id}: request fields nested under `request` (id, not requestId). */
export interface HotelPublicationDetailWire {
  request: Omit<HotelPublicationItem, 'requestId' | 'hotelName'> & { id: string; revisionId?: string | null };
  hotel: HotelPublicationDetail['hotel'];
  revision: HotelPublicationDetail['revision'];
  diff: PublicationDiffEntry[] | null;
  decisions: PublicationDecisionRow[] | null;
  media?: import('./partner').HotelMediaItem[] | null;
}

/** Flatten the nested detail into the item shape the admin page uses. Already flat input is returned as is. */
export function flattenPublicationDetail(w: HotelPublicationDetailWire | HotelPublicationDetail): HotelPublicationDetail {
  if (!('request' in w) || !w.request) return w as HotelPublicationDetail;
  const { id, ...rest } = w.request;
  return {
    ...rest,
    requestId: id,
    hotelName: (w.hotel as { name?: string } | null)?.name ?? '',
    hotel: w.hotel,
    revision: w.revision,
    diff: w.diff ?? [],
    decisions: w.decisions ?? [],
    media: w.media ?? [],
  } as HotelPublicationDetail;
}
export type PublicationReviewDecision = 'APPROVE' | 'REJECT' | 'APPROVE_AND_PUBLISH';
export type HotelStatusDecision = 'PUBLISH' | 'SUSPEND' | 'REINSTATE' | 'ARCHIVE';

// ---------- partner payouts (PAYOUT-CONTRACT.md sec. 6.2) ----------

export interface PayoutEventRow {
  fromStatus: PayoutStatus | null; toStatus: PayoutStatus; actorType: 'PARTNER' | 'ADMIN' | 'SYSTEM';
  reason: string | null; reference: string | null; occurredAt: string;
}
/** Admin list rows are PartnerPayout plus whatever the backend adds for the queue (bank status). */
export interface AdminPayout extends PartnerPayout {
  bankAccountStatus?: BankAccountStatus | null;
  requestedByEmail?: string | null;
}
export interface AdminPayoutDetail extends AdminPayout { events?: PayoutEventRow[]; organizationBalance?: PayoutCurrencyBalance | null }
export interface AdminPayoutPage { items: AdminPayout[]; page: number; size: number; total: number }
export interface AdminBankDetails { iban: string; accountHolderName: string }
export interface AdminBankAccountIban { bankAccountId: string; accountHolderName: string; iban: string }
export interface AdminBankAccount {
  id: string; organizationId: string; accountHolderName: string; ibanLast4: string; maskedIban: string;
  status: BankAccountStatus; verifiedAt: string | null; rejectReason: string | null; updatedAt: string; version: number;
}
/** One currency row of GET /api/admin/organizations/{id}/payout-balance (PayoutDtos.AdminBalanceItem). */
export interface AdminPayoutBalanceItem extends PayoutCurrencyBalance { adjustmentsNet: Amount; reconciles: boolean }
/** The whole answer (PayoutDtos.AdminBalanceResponse): `reconciles` is per currency row, never on the top level. */
export interface AdminPayoutBalance extends Omit<PartnerPayoutBalance, 'balances'> { balances: AdminPayoutBalanceItem[] }

/** PERSONA-FIXES-CONTRACT 10.1: one warning per currency row whose flag is false; empty when everything reconciles. */
export function reconcileWarnings(balances: Array<{ currency: string; reconciles: boolean }> | null | undefined): string[] {
  return (balances ?? []).filter(b => b.reconciles === false)
    .map(b => `Mutabakat tutmuyor (${b.currency}), kayıtları kontrol edin.`);
}
export interface PayoutAdjustmentRequest {
  currency: string; amount: number; direction: 'DEBIT' | 'CREDIT'; reason: string; orderItemId?: string; idempotencyKey: string;
}
export type AdminPayoutAction = 'approve' | 'processing' | 'paid' | 'failed' | 'cancel';

export type AdminPayoutActionKey = 'approve' | 'processing' | 'paid' | 'failed' | 'cancel';
export interface PayoutActionSpec { action: AdminPayoutActionKey; label: string; variant: 'primary' | 'secondary' | 'danger' | 'ghost' }

/** Mirrors PayoutStateMachine: only the actions valid for a status, plus a short hint. Terminal states have none. */
export function payoutActionsFor(status: PayoutStatus): { actions: PayoutActionSpec[]; hint: string | null } {
  switch (status) {
    case 'REQUESTED':
      return { hint: 'Bakiyeyi kontrol edip onaylayın.', actions: [
        { action: 'approve', label: 'Onayla', variant: 'primary' }, { action: 'cancel', label: 'İptal', variant: 'ghost' }] };
    case 'APPROVED':
      return { hint: "Havaleyi başlatırken İşleme al'a basin.", actions: [
        { action: 'processing', label: 'İşleme al', variant: 'secondary' }, { action: 'cancel', label: 'İptal', variant: 'ghost' }] };
    case 'PROCESSING':
      return { hint: 'Havale yapıldıysa Ödendi olarak işaretleyin.', actions: [
        { action: 'paid', label: 'Ödendi', variant: 'primary' }, { action: 'failed', label: 'Başarısız', variant: 'danger' }] };
    default:
      return { hint: null, actions: [] };
  }
}

export const adminApi = {
  payoutSettings: () => api.get<{ payoutBusinessDays: number | null }>('/api/admin/payout-settings'),
  setPayoutSettings: (payoutBusinessDays: number | null) =>
    api.put<{ payoutBusinessDays: number | null }>('/api/admin/payout-settings', { payoutBusinessDays }),
  bankAccountIban: (id: string) => api.get<AdminBankAccountIban>(`/api/admin/bank-accounts/${enc(id)}/iban`),
  payouts: (f: { status?: string; organizationId?: string; currency?: string; page?: number; size?: number } = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '') q.set(k, String(v));
    const s = q.toString();
    return api.get<AdminPayoutPage>(`/api/admin/payouts${s ? `?${s}` : ''}`);
  },
  payout: (id: string) => api.get<AdminPayoutDetail>(`/api/admin/payouts/${enc(id)}`),
  /** Audited full IBAN reveal. The caller must not keep the result beyond the view. */
  payoutBankDetails: (id: string) => api.get<AdminBankDetails>(`/api/admin/payouts/${enc(id)}/bank-details`),
  payoutAction: (id: string, action: AdminPayoutAction, body: { reason?: string; reference?: string; paidAt?: string; expectedVersion?: number }) =>
    api.post<AdminPayout>(`/api/admin/payouts/${enc(id)}/${action}`, body),
  bankAccounts: (status: BankAccountStatus = 'PENDING_VERIFICATION') =>
    api.get<AdminBankAccount[] | { items: AdminBankAccount[] }>(`/api/admin/bank-accounts?status=${status}`),
  verifyBankAccount: (id: string) => api.post<AdminBankAccount>(`/api/admin/bank-accounts/${enc(id)}/verify`, {}),
  rejectBankAccount: (id: string, reason: string) => api.post<AdminBankAccount>(`/api/admin/bank-accounts/${enc(id)}/reject`, { reason }),
  payoutBalance: (orgId: string) => api.get<AdminPayoutBalance>(`/api/admin/organizations/${enc(orgId)}/payout-balance`),
  payoutAdjustment: (orgId: string, body: PayoutAdjustmentRequest) =>
    api.post<unknown>(`/api/admin/organizations/${enc(orgId)}/payout-adjustments`, body),

  hotelPublications: (status: PublicationRequestStatus, page = 0, size = 20) =>
    api.get<HotelPublicationPage>(`/api/admin/hotel-publications?status=${status}&page=${page}&size=${size}`),
  hotelPublication: async (requestId: string) => {
    // The backend nests the request fields under "request" (AdminDetail record); the page works on a flat item.
    const res = await api.get<HotelPublicationDetailWire>(`/api/admin/hotel-publications/${enc(requestId)}`);
    return { ...res, data: flattenPublicationDetail(res.data) };
  },
  decideHotelPublication: (requestId: string, body: { decision: PublicationReviewDecision; reason: string | null; expectedVersion: number }) =>
    api.post<HotelPublicationItem>(`/api/admin/hotel-publications/${enc(requestId)}/decisions`, body),
  setHotelPublicationStatus: (hotelId: string, body: { decision: HotelStatusDecision; reason: string | null }) =>
    api.post<{ id: string; publicationStatus: PublicationStatus }>(`/api/admin/hotels/${enc(hotelId)}/publication-status`, body),

  orders: (f: AdminOrderFilter = {}) => api.get<AdminOrderPage>(`/api/admin/orders${adminOrdersQuery(f)}`),
  /** FLIGHT-AGENT 1.4 "Havayolu iptal etti": full fare and service fee refund of the order's flight items. */
  airlineCancel: (orderId: string) => api.post<null>(`/api/admin/orders/${enc(orderId)}/airline-cancel`, {}),
  organizations: (status: OrgFilter) => api.get<AdminOrganization[]>(`/api/admin/organizations?status=${status}`),
  /** One page of 100 with the total (PagedApiResponse.total): the 101st company is reachable (hog 01.01.2027). */
  organizationPage: (status: OrgFilter, page: number) =>
    api.get<AdminOrganization[]>(`/api/admin/organizations?status=${status}&page=${page}&size=100`) as Promise<{ data: AdminOrganization[]; total?: number }>,
  approveOrganization: (id: string) => api.post<null>(`/api/admin/organizations/${enc(id)}/approve`, {}),
  /** 5.2: back to the applicant with a reason (3..500), only for a submitted PENDING application. */
  returnOrganization: (id: string, reason: string) => api.post<AdminOrganization>(`/api/admin/organizations/${enc(id)}/return`, { reason }),
  reinstateOrganization: (id: string, reason: string) => api.post<null>(`/api/admin/organizations/${enc(id)}/reinstate`, { reason }),
  suspendOrganization: (id: string, reason: string) => api.post<null>(`/api/admin/organizations/${enc(id)}/suspend`, { reason }),

  userByEmail: (email: string) => api.get<AdminUser>(`/api/admin/users?email=${enc(email)}`),
  /** Names and e-mails of up to 100 users (reviewers, customers). Unknown ids are left out. */
  /** Prefix search on e-mail, first, last or full name, at most 100 rows. */
  searchUsers: (q: string, size = 100) => api.get<AdminUser[]>(`/api/admin/users?q=${enc(q)}&size=${size}`),
  /** w2: the split of an order (who paid, who not, deadline), package-booking, admin only; data null without a split. */
  orderSplit: (orderId: string) => api.get<import('./order-money').AdminSplit | null>(`/api/admin/orders/${enc(orderId)}/split`),
  usersByIds: (ids: string[]) => api.get<AdminUser[]>(`/api/admin/users/by-ids?ids=${ids.map(enc).join(',')}`),
  changeRole: (id: string, role: 'USER' | 'ADMIN') => api.post<AdminUser>(`/api/admin/users/${enc(id)}/role`, { role }),

  airports: () => api.get<Airport[]>('/api/airports'),
  createAirport: (b: AirportRequest) => api.post<Airport>('/api/airports', b),
  updateAirport: (id: string, b: AirportRequest) => api.put<Airport>(`/api/airports/${enc(id)}`, b),
  deleteAirport: (id: string) => api.del(`/api/airports/${enc(id)}`),

  /** One bounded page of flights (backend default size 50, max 200; filters run on the server) plus X-Total-Count. */
  flights: (p: FlightListParams = {}) => flightsWithTotal(p),
  createFlight: (b: FlightRequest) => api.post<Flight>('/api/flights', b),
  updateFlight: (id: string, b: FlightRequest) => api.put<Flight>(`/api/flights/${enc(id)}`, b),
  cancelFlight: (id: string) => api.post<Flight>(`/api/flights/${enc(id)}/cancel`, {}),
  deleteFlight: (id: string) => api.del(`/api/flights/${enc(id)}`),


  createSeatsBulk: (b: BulkSeatRequest) => api.post<{ flightNumber: string; created: number }>('/api/seat-inventory/seats/bulk', b),
  availableSeatCount: (flightNumber: string) => api.get<number>(`/api/seat-inventory/seats/${enc(flightNumber)}/count`),
};

// ---------- hotel photo review (hotel-service V11) ----------

export interface AdminHotelMedia {
  media: import('./partner').HotelMediaItem;
  hotelName: string | null;
  organizationId: string;
  uploadedBy: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  decisions: Array<{ id: string; decision: 'APPROVE' | 'REJECT'; fromStatus: string; toStatus: string; reason: string | null; actorUserId: string; createdAt: string }>;
}
export interface AdminHotelMediaPage { items: AdminHotelMedia[]; page: number; size: number; total: number }

export const adminMediaApi = {
  list: (reviewStatus: import('./partner').MediaReviewStatus, page = 0, size = 20) =>
    api.get<AdminHotelMediaPage>(`/api/admin/hotel-media?reviewStatus=${reviewStatus}&page=${page}&size=${size}`),
  decide: (mediaId: string, body: { decision: 'APPROVE' | 'REJECT'; reason: string | null }) =>
    api.post<AdminHotelMedia>(`/api/admin/hotel-media/${enc(mediaId)}/decisions`, body),
  file: async (mediaId: string): Promise<Blob> => {
    const token = typeof window !== 'undefined' ? (sessionStorage.getItem('waylo_token') ?? localStorage.getItem('waylo_token')) : null;
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080'}/api/admin/hotel-media/${enc(mediaId)}/file`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new Error('Fotoğraf yüklenemedi');
    return res.blob();
  },
};
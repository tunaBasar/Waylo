/**
 * Bus vertical: types, API client (partner, admin, customer) and pure helpers.
 * Field names mirror bus-service DTOs (see BUS-CONTRACT.md). Partner paths use /api/bus-partner.
 */
import { api, ApiError, SALES_CLOSED_MESSAGE, connectionErrorText } from './api';
import { friendlyFieldError } from './panel-errors';
import type { IdentityType } from './identity';
import type { FareDay } from './flight-fares';

export type SeatLayout = 'TWO_PLUS_TWO' | 'TWO_PLUS_ONE';
export type Gender = 'FEMALE' | 'MALE';
export type BookingStatus = 'HELD' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
export type BusDocStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type BusDocType =
  | 'TRANSPORT_AUTHORIZATION' | 'TAX_CERTIFICATE' | 'AGENCY_CONTRACT'
  | 'VEHICLE_REGISTRATION' | 'VEHICLE_CARD' | 'TRAFFIC_INSURANCE' | 'SEAT_ACCIDENT_INSURANCE';

export const ORG_BUS_DOC_TYPES: BusDocType[] = ['TRANSPORT_AUTHORIZATION', 'TAX_CERTIFICATE', 'AGENCY_CONTRACT'];
export const BUS_BUS_DOC_TYPES: BusDocType[] = ['VEHICLE_REGISTRATION', 'VEHICLE_CARD', 'TRAFFIC_INSURANCE', 'SEAT_ACCIDENT_INSURANCE'];

export const BUS_DOC_LABEL: Record<BusDocType, string> = {
  TRANSPORT_AUTHORIZATION: 'Yetki belgesi (D1/B1)',
  TAX_CERTIFICATE: 'Vergi levhası',
  AGENCY_CONTRACT: 'Acentelik sözleşmesi',
  VEHICLE_REGISTRATION: 'Araç ruhsatı',
  VEHICLE_CARD: 'Taşıt kartı',
  TRAFFIC_INSURANCE: 'Zorunlu trafik sigortası',
  SEAT_ACCIDENT_INSURANCE: 'Zorunlu koltuk ferdi kaza sigortası',
};

/** Explanations shown next to company documents (BUS-COMPLIANCE-CONTRACT.md section 2.2). */
export const BUS_DOC_HINT: Partial<Record<BusDocType, string>> = {
  TRANSPORT_AUTHORIZATION: 'Ulaştırma Bakanlığı yetki belgesi. Yalnız tarifeli taşımacılık belgeleri (D1, B1) kabul edilir.',
  AGENCY_CONTRACT: 'Waylo\'nun sizin adınıza bilet satabilmesi için acentelik sözleşmesi (PDF).',
};

/** Section 2.1: D1/B1 scheduled carriers only; D2/B2 are listed so the partner sees why they are refused. */
export type AuthorizationType = 'D1' | 'B1' | 'D2' | 'B2';
export const AUTHORIZATION_TYPES: { value: AuthorizationType; label: string }[] = [
  { value: 'D1', label: 'D1 (yurt içi tarifeli yolcu taşımacılığı)' },
  { value: 'B1', label: 'B1 (uluslararası tarifeli yolcu taşımacılığı)' },
  { value: 'D2', label: 'D2 (yurt içi tarifesiz)' },
  { value: 'B2', label: 'B2 (uluslararası tarifesiz)' },
];
export const UNSCHEDULED_AUTHORIZATION_MESSAGE = 'Tarifesiz taşımacılık belgesiyle bilet satılamaz.';
export function isScheduledAuthorization(t: AuthorizationType): boolean {
  return t === 'D1' || t === 'B1';
}

export const AGENT_PROFILE_FIELDS: { key: keyof AgentProfileInput; label: string; hint?: string }[] = [
  { key: 'tradeName', label: 'Ticaret unvanı' },
  { key: 'address', label: 'Adres' },
  { key: 'authorizationNumber', label: 'F1 yetki belgesi no' },
  { key: 'taxOffice', label: 'Vergi dairesi' },
  { key: 'taxNumber', label: 'Vergi no', hint: '10 veya 11 hane' },
  { key: 'mersisNumber', label: 'MERSİS no', hint: '16 hane' },
  { key: 'phone', label: 'Telefon' },
  { key: 'email', label: 'E-posta' },
];

/** Mirrors the backend AgentProfileRequest checks; returns Turkish errors per field (empty object when valid). */
export function validateAgentProfile(p: AgentProfileInput): Partial<Record<keyof AgentProfileInput, string>> {
  const errors: Partial<Record<keyof AgentProfileInput, string>> = {};
  for (const f of AGENT_PROFILE_FIELDS) {
    if (!p[f.key]?.trim()) errors[f.key] = `${f.label} zorunlu.`;
  }
  if (!errors.taxNumber && !/^\d{10,11}$/.test(p.taxNumber.trim())) errors.taxNumber = 'Vergi no 10 veya 11 haneli olmalı.';
  if (!errors.mersisNumber && !/^\d{16}$/.test(p.mersisNumber.trim())) errors.mersisNumber = 'MERSİS no 16 haneli olmalı.';
  if (!errors.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) errors.email = 'Geçerli bir e-posta girin.';
  return errors;
}

export const AGENT_PROFILE_MISSING_WARNING =
  'Acente bilgileri eksik: otobüs bileti satışı kapalı. Biletlerde ve ödeme sayfasında gösterilecek tüm alanları doldurun.';

/** Banner text for missing company documents (F70): Turkish labels, never the raw enum. */
export function missingBusDocumentsText(types: string[]): string {
  const labels = types.map(t => (Object.prototype.hasOwnProperty.call(BUS_DOC_LABEL, t) ? BUS_DOC_LABEL[t as BusDocType] : 'Bilinmiyor'));
  return `Eksik firma belgeleri: ${labels.join(', ')}. Belgeler sayfasından yükleyin.`;
}

export const LAYOUT_LABEL: Record<SeatLayout, string> = { TWO_PLUS_TWO: '2+2', TWO_PLUS_ONE: '2+1' };
export const GENDER_LABEL: Record<Gender, string> = { FEMALE: 'Kadın', MALE: 'Erkek' };
export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  HELD: 'Rezerve', CONFIRMED: 'Onaylı', CANCELLED: 'İptal', EXPIRED: 'Süresi doldu',
};

export interface Terminal { id: string; city: string; name: string; active: boolean }
export interface BusUnit {
  id: string; organizationId: string; plateNumber: string; brand: string; model: string; year: number;
  layout: SeatLayout; rowCount: number; seatCount: number; active: boolean; sellable: boolean;
  missingDocuments: BusDocType[];
  wheelchairSpace?: 'YES' | 'NO' | null; rampOrLift?: 'YES' | 'NO' | null;
}
export interface BusRequest {
  plateNumber: string; brand: string; model: string; year: number; layout: SeatLayout; rowCount: number;
  active?: boolean; wheelchairSpace?: 'YES' | 'NO' | null; rampOrLift?: 'YES' | 'NO' | null;
}
export interface TripStopInput { terminalId: string; arrivalAt: string; departureAt: string }
export interface TripFareInput { fromSeq: number; toSeq: number; price: number }
export interface TripRequest { busId: string; code: string; currency: string; stops: TripStopInput[]; fares: TripFareInput[] }
export interface TripStop { seq: number; terminalId: string; city: string | null; terminalName: string | null; arrivalAt: string | null; departureAt: string | null }
export interface Trip {
  id: string; organizationId: string; busId: string; code: string; status: 'PUBLISHED' | 'CANCELLED';
  currency: string; stops: TripStop[]; fares: TripFareInput[]; soldSeats: number; seatCount: number;
  scheduleId: string | null;
}
export type Weekday = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';
export interface ScheduleStopInput { terminalId: string; arrivalOffsetMinutes: number; departureOffsetMinutes: number }
export interface ScheduleRequest {
  busId: string; code: string; currency: string; weekdays: Weekday[]; departureTime: string; validFrom: string;
  validTo: string | null; horizonDays: number; stops: ScheduleStopInput[]; fares: TripFareInput[];
  expectedVersion?: number | null;
}
export interface TripSchedule {
  id: string; organizationId: string; busId: string; code: string; currency: string; weekdays: Weekday[];
  departureTime: string; validFrom: string; validTo: string | null; horizonDays: number; active: boolean;
  version: number; stops: (ScheduleStopInput & { seq: number; city: string | null; terminalName: string | null })[];
  fares: TripFareInput[]; nextDepartures: string[]; generatedCount: number;
}
export interface ScheduleSummary { created: number; updated: number; skippedExisting: number; skippedManual: number; skippedPast: number }
export interface ScheduleResult { schedule: TripSchedule; summary: ScheduleSummary }
export interface BusDocument {
  id: string; organizationId: string; busId: string | null; type: BusDocType; documentNumber: string;
  validUntil: string | null; status: BusDocStatus; rejectReason: string | null; fileName: string;
  authorizationType?: AuthorizationType | null; authorizationNumber?: string | null;
}
/** Waylo's agent identity (section 1), ADMIN only. `complete` false means bus sales are closed. */
export interface AgentProfileInput {
  tradeName: string; address: string; authorizationNumber: string; taxOffice: string; taxNumber: string;
  mersisNumber: string; phone: string; email: string;
}
export interface AgentProfile extends Partial<Record<keyof AgentProfileInput, string | null>> {
  complete: boolean; updatedBy: string | null; updatedAt: string | null;
}
export interface AdminBusDocument { document: BusDocument; organizationName: string | null; busLabel: string | null; organizationDeleted?: boolean }
export interface BusPartnerStatus { sellable: boolean; missingOrgDocuments: BusDocType[]; salesEnabled: boolean }

/**
 * Trip badge (D-BUS-TRIP, 2026-11-26): a PUBLISHED trip is only on sale when the company is sellable and its bus
 * is sellable; otherwise customers do not see it, so the partner must not read "Yayinda" as "selling".
 */
export function tripBadge(tripStatus: string, companySellable: boolean | null, busSellable: boolean | null, departed = false):
  { label: string; tone: 'success' | 'warning' | 'neutral'; hint: string | null } {
  if (tripStatus !== 'PUBLISHED') return { label: 'İptal', tone: 'neutral', hint: null };
  // s3-otobus-firmasi-3 (4): a trip whose departure hour has passed is no longer on sale
  if (departed) return { label: 'Kalktı', tone: 'neutral', hint: null };
  if (companySellable === false) {
    return { label: 'Satışta değil', tone: 'warning', hint: 'Firma onayı ve firma belgeleri tamamlanmadan sefer müşterilere gösterilmez.' };
  }
  if (busSellable === false) {
    return { label: 'Satışta değil', tone: 'warning', hint: 'Otobüsün belgeleri eksik veya onay bekliyor.' };
  }
  return { label: 'Satışta', tone: 'success', hint: null };
}
/** identityNumber: full on the partner manifest, masked ("*******1234") on customer views; legacy tickets have none. */
export interface Ticket {
  id: string; seatNo: number; passengerName: string; gender: Gender; price: number; status: BookingStatus;
  identityType?: IdentityType | null; identityNumber?: string | null; nationality?: string | null;
  /** "Engelli yolcu" (BUS-COMPLIANCE section 3) */
  disabled?: boolean;
  /** DECISIONS-3112 3.1: "Veli" of a minor; null for adults, missing on old tickets */
  guardianName?: string | null;
}
export interface BusBooking {
  id: string; organizationId: string; tripId: string; fromSeq: number; toSeq: number; currency: string;
  totalAmount: number; status: BookingStatus; boardingAt: string | null; tickets: Ticket[]; createdAt: string | null;
  /** null on bookings sold before BUS-COMPLIANCE section 3 */
  contactPhone?: string | null; contactEmail?: string | null;
}
import type { BusStop } from './bus-route';
export interface TripOffer {
  tripId: string; organizationId: string; companyName: string | null; code: string; fromSeq: number; toSeq: number;
  fromCity: string; toCity: string; departureAt: string; arrivalAt: string; price: number; currency: string;
  availableSeats: number; busBrand: string; busModel: string; layout: SeatLayout;
  /** y2: the company's statement, YES / NO / null = not stated */
  wheelchairSpace?: 'YES' | 'NO' | null; rampOrLift?: 'YES' | 'NO' | null;
  /** section 27; optional so older responses still render */
  fromTerminalName?: string | null; toTerminalName?: string | null; stops?: BusStop[] | null;
}
export interface SeatState { seatNo: number; available: boolean; occupantGender: Gender | null }
/** allowMixedGenderNeighbours: the company's seat rule (BUS-COMPLIANCE section 4); missing on older responses = false. */
export interface SeatMap {
  tripId: string; layout: SeatLayout; rowCount: number; fromSeq: number; toSeq: number; seats: SeatState[];
  allowMixedGenderNeighbours?: boolean; saleInfo?: BusSaleInfo | null;
}
/** Section 6.1: carrier and seller shown before payment; fields null when unknown. */
export interface BusSaleInfo {
  carrierName: string | null; carrierAuthorizationType: string | null; carrierAuthorizationNumber: string | null;
  agentTradeName: string | null; agentMersisNumber: string | null; agentAuthorizationNumber: string | null;
  agentAddress: string | null;
  /** The carrier's own address from its bus settings (BUS-COMPLIANCE 10.2 d); missing on older responses. */
  carrierAddress?: string | null;
}
export interface PassengerInput {
  seatNo: number; name: string; gender: Gender; identityType: IdentityType; identityNumber: string; nationality?: string;
  disabled?: boolean;
  /** DECISIONS-3112 3.1 (lib/bus-guardian): birth date always, guardian only for a minor on the departure day */
  birthDate?: string; guardianName?: string; guardianPhone?: string; guardianSeatNo?: number;
}
/** contactPhone/contactEmail/kvkkConsent: BUS-COMPLIANCE section 3, required by the backend for new bookings. */
export interface BusOrderRequest {
  tripId: string; fromSeq: number; toSeq: number; passengers: PassengerInput[]; promoCode?: string;
  contactPhone: string; contactEmail: string; kvkkConsent: boolean;
}
/** Partner bus settings (section 4, 10.2 d). address = the carrier's address for the e-ticket; leave it out to keep it, '' clears it. */
export interface BusCompanySettings { allowMixedGenderNeighbours: boolean; address?: string | null; /** D143, null = not stated */ petRule?: string | null }
/** Carrier manifest row (section 7): full identity, only on this screen. */
export interface ManifestPassenger {
  ticketId: string; bookingId: string | null; seatNo: number; passengerName: string | null; gender: Gender | null;
  identityType: IdentityType | null; identityNumber: string | null; nationality: string | null; disabled: boolean;
  contactPhone: string | null; contactEmail: string | null; boardingStop: string | null; alightingStop: string | null;
  price: number | null; status: BookingStatus; bookedAt: string | null;
  /** 3.3: a seat the company sold itself, "Firma satışı"; identity, contact and price are null then */
  companySale?: boolean;
  /** 3.1: age on the boarding day and the guardian; null on adults and old tickets without a birth date */
  age?: number | null; guardianName?: string | null; guardianPhone?: string | null;
}
export interface TripManifest {
  tripId: string; code: string; departureAt: string; tripStatus: 'PUBLISHED' | 'CANCELLED'; rows: ManifestPassenger[];
  /** s3-otobus-firmasi-3: seats the company closed without a passenger; no passengers, listed apart. */
  closedSeats?: number[];
}

const enc = encodeURIComponent;
const P = (orgId: string) => `/api/bus-partner/organizations/${enc(orgId)}`;

export const partnerBusApi = {
  status: (orgId: string) => api.get<BusPartnerStatus>(`${P(orgId)}/status`),
  terminals: (orgId: string) => api.get<Terminal[]>(`${P(orgId)}/terminals`),
  buses: (orgId: string) => api.get<BusUnit[]>(`${P(orgId)}/buses`),
  createBus: (orgId: string, body: BusRequest) => api.post<BusUnit>(`${P(orgId)}/buses`, body),
  updateBus: (orgId: string, id: string, body: BusRequest) => api.put<BusUnit>(`${P(orgId)}/buses/${enc(id)}`, body),
  setBusActive: (orgId: string, id: string, active: boolean) =>
    api.post<BusUnit>(`${P(orgId)}/buses/${enc(id)}/${active ? 'activate' : 'deactivate'}`, {}),
  /** One page of the company's trips (query from lib/bus-trip-list.ts tripQueryString). */
  tripPage: (orgId: string, query: string) => api.get<{ items: Trip[]; page: number; size: number; total: number }>(`${P(orgId)}/trips?${query}`),
  /** The given trips of the company, at most 100 (the bookings list). */
  tripsByIds: (orgId: string, ids: string[]) =>
    api.get<{ items: Trip[] }>(`${P(orgId)}/trips?${ids.map(i => `ids=${enc(i)}`).join('&')}`),
  tripLines: (orgId: string) => api.get<{ fromCity: string; toCity: string }[]>(`${P(orgId)}/trips/lines`),
  createTrip: (orgId: string, body: TripRequest) => api.post<Trip>(`${P(orgId)}/trips`, body),
  /** reason: required by the backend when the trip has sold tickets (BUS-COMPLIANCE section 5.4, full refunds). */
  cancelTrip: (orgId: string, id: string, reason?: string) =>
    api.post<Trip>(`${P(orgId)}/trips/${enc(id)}/cancel`, reason ? { reason } : {}),
  schedules: (orgId: string) => api.get<TripSchedule[]>(`${P(orgId)}/trip-schedules`),
  createSchedule: (orgId: string, body: ScheduleRequest) => api.post<ScheduleResult>(`${P(orgId)}/trip-schedules`, body),
  updateSchedule: (orgId: string, id: string, body: ScheduleRequest) =>
    api.put<ScheduleResult>(`${P(orgId)}/trip-schedules/${enc(id)}`, body),
  setScheduleActive: (orgId: string, id: string, active: boolean) =>
    api.post<ScheduleResult | { schedule: TripSchedule }>(`${P(orgId)}/trip-schedules/${enc(id)}/${active ? 'activate' : 'deactivate'}`, {}),
  applySchedules: (orgId: string) => api.post<ScheduleSummary>(`${P(orgId)}/trip-schedules/apply`, {}),
  documents: (orgId: string) => api.get<BusDocument[]>(`${P(orgId)}/documents`),
  uploadDocument: (orgId: string, body: {
    file: File; type: BusDocType; documentNumber: string; validUntil: string | null; busId: string | null;
    authorizationType?: AuthorizationType | null; authorizationNumber?: string | null;
  }) => {
    const fd = new FormData();
    fd.append('file', body.file);
    fd.append('type', body.type);
    fd.append('documentNumber', body.documentNumber);
    if (body.validUntil) fd.append('validUntil', body.validUntil);
    if (body.busId) fd.append('busId', body.busId);
    if (body.authorizationType) fd.append('authorizationType', body.authorizationType);
    if (body.authorizationNumber) fd.append('authorizationNumber', body.authorizationNumber);
    return api.postForm<BusDocument>(`${P(orgId)}/documents`, fd);
  },
  downloadDocument: (orgId: string, id: string) => api.getBlob(`${P(orgId)}/documents/${enc(id)}/file`),
  settings: (orgId: string) => api.get<BusCompanySettings>(`${P(orgId)}/settings`),
  saveSettings: (orgId: string, body: BusCompanySettings) => api.put<BusCompanySettings>(`${P(orgId)}/settings`, body),
  /** One page of sold and cancelled bookings (query from lib/bus-trip-list.ts bookingQueryString). */
  bookingPage: (orgId: string, query: string) =>
    api.get<{ items: BusBooking[]; page: number; size: number; total: number }>(`${P(orgId)}/bookings?${query}`),
  manifest: (orgId: string, tripId: string) => api.get<TripManifest>(`${P(orgId)}/trips/${enc(tripId)}/manifest`),
};

export const adminBusApi = {
  documents: () => api.get<AdminBusDocument[]>('/api/admin/bus-documents'),
  approve: (id: string) => api.post<BusDocument>(`/api/admin/bus-documents/${enc(id)}/approve`, {}),
  reject: (id: string, reason: string) => api.post<BusDocument>(`/api/admin/bus-documents/${enc(id)}/reject`, { reason }),
  terminals: () => api.get<Terminal[]>('/api/admin/bus-terminals'),
  createTerminal: (city: string, name: string) => api.post<Terminal>('/api/admin/bus-terminals', { city, name }),
  agentProfile: () => api.get<AgentProfile>('/api/admin/bus-agent-profile'),
  saveAgentProfile: (body: AgentProfileInput) => api.put<AgentProfile>('/api/admin/bus-agent-profile', body),
};

export const customerBusApi = {
  salesStatus: () => api.get<{ enabled: boolean }>('/api/bus-sales-status'),
  terminals: () => api.get<Terminal[]>('/api/bus-terminals'),
  search: (fromCity: string, toCity: string, date: string) =>
    api.get<TripOffer[]>(`/api/bus-trips?fromCity=${enc(fromCity)}&toCity=${enc(toCity)}&date=${enc(date)}`),
  calendar: (fromCity: string, toCity: string, start: string, days = 7) =>
    api.get<FareDay[]>(`/api/bus-trips/calendar?fromCity=${enc(fromCity)}&toCity=${enc(toCity)}&start=${enc(start)}&days=${days}`),
  seats: (tripId: string, fromSeq: number, toSeq: number) =>
    api.get<SeatMap>(`/api/bus-trips/${enc(tripId)}/seats?fromSeq=${fromSeq}&toSeq=${toSeq}`),
  order: (body: BusOrderRequest) => api.post<{ id: string }>('/api/orders/bus', body),
  mine: () => api.get<BusBooking[]>('/api/bus-bookings/me'),
  eTicket: (bookingId: string) => api.get<BusETicket>(`/api/bus-bookings/${enc(bookingId)}/e-ticket`),
};

/** Section 6.2 e-ticket: masked identities, a ticket number per seat, PNR, stops, carrier and agent data. */
export interface BusETicket {
  booking: BusBooking & { id: string };
  pnr: string; boardingStop: string | null; boardingAt: string | null; alightingStop: string | null; arrivalAt: string | null;
  sale: BusSaleInfo | null; agentTaxOffice: string | null; agentTaxNumber: string | null;
}

/** Seller and carrier lines of the e-ticket (md. 36/3): agent name/title, address, F1, tax; carrier and its authorization. */
export function eTicketPartyLines(t: BusETicket,
  tr: (text: string, values?: Record<string, string | number>) => string = fillIn): string[] {
  const s = t.sale;
  const out = [...saleInfoLines(s, tr)];
  if (s?.carrierAddress) {
    // after the carrier's licence line when there is one, else after the carrier sentence
    const licence = out.findIndex((l) => l.startsWith(tr('Taşıyıcının yetki belgesi: {number}', { number: '' })));
    const at = licence >= 0 ? licence : out.findIndex((l) => l.startsWith(tr('Taşıyıcı: {name}', { name: '' })));
    out.splice(at + 1, 0, tr('Taşıyıcı adresi: {address}', { address: s.carrierAddress }));
  }
  if (s?.agentAddress) out.push(tr('Acente adresi: {address}', { address: s.agentAddress }));
  if (t.agentTaxNumber) out.push(tr('Acente vergi: {number}', { number: `${t.agentTaxOffice ? `${t.agentTaxOffice} ` : ''}${t.agentTaxNumber}` }));
  return out;
}

// ── pure helpers (no DOM, unit tested) ───────────────────────────────────────

/** Seats per row for a layout. */
export function seatsPerRow(layout: SeatLayout): number {
  return layout === 'TWO_PLUS_TWO' ? 4 : 3;
}

/** Splits seats into rows. Each row is [left block, right block]; a 2+1 right block has one seat. */
export function seatRows(layout: SeatLayout, seats: SeatState[]): SeatState[][][] {
  const per = seatsPerRow(layout);
  const rows: SeatState[][][] = [];
  for (let i = 0; i < seats.length; i += per) {
    const row = seats.slice(i, i + per);
    rows.push([row.slice(0, 2), row.slice(2)]);
  }
  return rows;
}

/**
 * i3 (01.01.2027): where a seat is, for the screen reader and the plan: its row (row 1 is at the driver, the last row at the
 * back), window or aisle. "ön sıra, cam kenarı", "3. sıra, koridor", "arka sıra, cam kenarı".
 */
export function seatPlace(layout: SeatLayout, seatNo: number, seatCount: number): { row: number; rows: number; window: boolean } {
  const per = seatsPerRow(layout);
  const idx = (seatNo - 1) % per;
  return { row: Math.floor((seatNo - 1) / per) + 1, rows: Math.max(1, Math.ceil(seatCount / per)), window: idx === 0 || idx === per - 1 };
}

export function seatPlaceText(layout: SeatLayout, seatNo: number, seatCount: number,
  t: (text: string, values?: Readonly<Record<string, string | number>>) => string = (s, v) => s.replace(/\{(\w+)\}/g, (a, k: string) => (v && k in v ? String(v[k]) : a))): string {
  const p = seatPlace(layout, seatNo, seatCount);
  const row = p.row === 1 ? t('ön sıra') : p.row === p.rows ? t('arka sıra') : t('{row}. sıra', { row: p.row });
  return `${row}, ${p.window ? t('cam kenarı') : t('koridor')}`;
}

/** The seat sharing a 2-seat block, or null (single seat of a 2+1 row). */
export function neighborSeat(layout: SeatLayout, seatNo: number): number | null {
  const per = seatsPerRow(layout);
  const idx = (seatNo - 1) % per;
  if (layout === 'TWO_PLUS_ONE' && idx === 2) return null;
  return idx % 2 === 0 ? seatNo + 1 : seatNo - 1;
}

/**
 * Client side mirror of the backend gender rule, for early feedback only (the server decides).
 * A seat is blocked for `gender` when its neighbour is taken by the other gender and is not
 * one of the seats the user already picked in this booking. allowMixed: the company allows mixed neighbours (section 4).
 */
export function seatBlockedByGender(
  layout: SeatLayout, seats: SeatState[], seatNo: number, gender: Gender, picked: number[], allowMixed = false,
): boolean {
  if (allowMixed) return false;
  const n = neighborSeat(layout, seatNo);
  if (n === null || picked.includes(n)) return false;
  const other = seats.find(s => s.seatNo === n);
  return !!other && !other.available && other.occupantGender !== null && other.occupantGender !== gender;
}

/** Seat-map legend (section 4): the gender rule belongs to the company, not to Waylo. */
export function seatRuleText(allowMixedGenderNeighbours: boolean | undefined): string {
  return allowMixedGenderNeighbours
    ? 'Firma kuralı: bu firma yan yana farklı cinsiyetten yolcu satışına izin veriyor.'
    : 'Firma kuralı: yan yana farklı cinsiyetten, aynı biletlemede olmayan yolcular oturamaz.';
}
export const SEAT_GENDER_CONFLICT_TEXT = 'Firma kuralı: yan koltukta farklı cinsiyetten yolcu var. Başka koltuk seçin.';

/** Section 3.2: the passenger notice box (BUS_PASSENGER_NOTICE_TEXT, lib/legal-texts); the link opens the privacy notice. */
export const BUS_PRIVACY_PATH = '/bus/yolcu-aydinlatma';
export const KVKK_CONSENT_ERROR = 'Devam etmek için yolcu bilgileri aydınlatma metnini onaylayın.';

/** Mirrors bus-service PassengerContact: Turkish error per field, empty object when valid. */
export function contactErrors(phone: string, email: string): { phone?: string; email?: string } {
  const out: { phone?: string; email?: string } = {};
  const p = phone.trim();
  const digits = p.replace(/[\s()+-]/g, '');
  if (!/^[0-9+()\s-]{7,30}$/.test(p) || !/^[0-9]{7,15}$/.test(digits)) out.phone = 'Geçerli bir telefon numarası girin.';
  const e = email.trim();
  if (e.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) out.email = 'Geçerli bir e-posta adresi girin.';
  return out;
}

/** Section 3.1: first and last name per seat, sent as one name (backend field). */
export function passengerFullName(firstName: string, lastName: string): string {
  return `${firstName.trim()} ${lastName.trim()}`.trim();
}
export function nameComplete(firstName: string, lastName: string): boolean {
  return firstName.trim().length >= 1 && lastName.trim().length >= 1 && passengerFullName(firstName, lastName).length >= 2;
}

/** Section 6.1: the missing withdrawal right; the cancellation rule comes from GET /api/cancellation-policies (lib/cancellation). */
export const NO_WITHDRAWAL_NOTE = 'Yolcu taşımacılığında 14 günlük cayma hakkı yoktur.';

/** o3 (01.01.2027): the carrier sentence of the purchase page, the order and the e-ticket. */
export const BUS_CARRIER_SENTENCE = 'Taşıyıcı: {name}. Bileti Waylo aracılığıyla satın alıyorsunuz.';

/**
 * Section 6.1 lines: carrier with authorization, seller (agent) with MERSİS. Lines with unknown data are left out.
 * tr: the screen's t() (DECISIONS-3112 9); without it the Turkish whole sentences are filled in.
 */
export function saleInfoLines(i: BusSaleInfo | null | undefined,
  tr: (text: string, values?: Record<string, string | number>) => string = fillIn): string[] {
  if (!i) return [];
  const out: string[] = [];
  if (i.carrierName) {
    const name = i.carrierName;
    // o3: one form on the purchase page and the order: the carrier runs the trip, Waylo sells as agent
    out.push(tr(BUS_CARRIER_SENTENCE, { name }));
    if (i.carrierAuthorizationNumber) out.push(tr('Taşıyıcının yetki belgesi: {number}', {
      number: `${i.carrierAuthorizationType ? `${i.carrierAuthorizationType} ` : ''}${i.carrierAuthorizationNumber}` }));
  }
  if (i.agentTradeName) {
    const name = i.agentTradeName;
    const mersis = i.agentMersisNumber ?? '';
    const auth = i.agentAuthorizationNumber ?? '';
    if (mersis && auth) out.push(tr('Aracı acente: {name}, MERSİS {mersis}, acente yetki belgesi {number}', { name, mersis, number: auth }));
    else if (mersis) out.push(tr('Aracı acente: {name}, MERSİS {mersis}', { name, mersis }));
    else if (auth) out.push(tr('Aracı acente: {name}, acente yetki belgesi {number}', { name, number: auth }));
    else out.push(tr('Aracı acente: {name}', { name }));
  }
  return out;
}

function fillIn(text: string, values?: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (all, k: string) => (values && k in values ? String(values[k]) : all));
}

/** lang 'en' (DECISIONS-3112 9): en-GB "31/12/2026 14:30"; Turkish "31.12.2026 14:30". */
export function formatTripTime(iso: string | null | undefined, lang: 'tr' | 'en' = 'tr'): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  const sep = lang === 'en' ? '/' : '.';
  return m ? `${m[3]}${sep}${m[2]}${sep}${m[1]} ${m[4]}:${m[5]}` : iso;
}

export function formatClock(iso: string | null | undefined): string {
  const m = (iso ?? '').match(/T(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : '';
}

/** Turkish lira style amount, no Intl dependency so tests are locale independent. "850,00 TL", not "850.00 TRY" (F72). */
export function formatMoney(amount: number, currency = 'TRY', lang: 'tr' | 'en' = 'tr'): string {
  const [int, dec] = (Math.round(amount * 100) / 100).toFixed(2).split('.');
  if (lang === 'en') {
    // glossary: en-GB numbers, the lira sign first ("₺2,400.50")
    const g = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return currency === 'TRY' ? `₺${g}.${dec}` : `${g}.${dec} ${currency}`;
  }
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${grouped},${dec} ${currency === 'TRY' ? 'TL' : currency}`;
}

const DAY_ORDER: Weekday[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const DAY_SHORT: Record<Weekday, string> = {
  MONDAY: 'Pzt', TUESDAY: 'Sal', WEDNESDAY: 'Çar', THURSDAY: 'Per', FRIDAY: 'Cum', SATURDAY: 'Cmt', SUNDAY: 'Paz',
};
export const WEEKDAYS: { value: Weekday; label: string }[] = DAY_ORDER.map(value => ({ value, label: DAY_SHORT[value] }));

/** "Pzt Cum Paz": week order, duplicates dropped, unknown names ignored. */
export function weekdayLabel(days: readonly string[]): string {
  return DAY_ORDER.filter(d => days.includes(d)).map(d => DAY_SHORT[d]).join(' ');
}

export interface ScheduleClockStop { terminalId: string; arrival: string; arrivalNextDay: boolean; departure: string; departureNextDay: boolean }

function clockMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]); const min = Number(m[2]);
  return h > 23 || min > 59 ? null : h * 60 + min;
}

/**
 * Clock times (HH:mm, optional "+1 gun" marker per time) to minute offsets from the first departure.
 * The first stop is always 0/0. Returns null when a time is missing or invalid. A time that is earlier than the
 * previous one without a marker is not auto-corrected: the backend rejects it with INVALID_SCHEDULE.
 */
export function scheduleOffsets(departureTime: string, stops: ScheduleClockStop[]): ScheduleStopInput[] | null {
  const base = clockMinutes(departureTime);
  if (base === null) return null;
  const out: ScheduleStopInput[] = [];
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    if (i === 0) { out.push({ terminalId: s.terminalId, arrivalOffsetMinutes: 0, departureOffsetMinutes: 0 }); continue; }
    const last = i === stops.length - 1;
    const a = clockMinutes(s.arrival);
    const d = last ? a : clockMinutes(s.departure);
    if (a === null || d === null) return null;
    const arrival = a + (s.arrivalNextDay ? 1440 : 0) - base;
    // The last stop has no departure field: the payload repeats the arrival.
    const departure = last ? arrival : d + (s.departureNextDay ? 1440 : 0) - base;
    out.push({ terminalId: s.terminalId, arrivalOffsetMinutes: arrival, departureOffsetMinutes: departure });
  }
  return out;
}

export const CLOCK_ORDER_MESSAGE = 'Bu saat bir önceki saatten erken. Gece yarısını geçtiyse "+1 gün" kutusunu işaretleyin.';

/**
 * Per stop and field, the message to show next to a time that is earlier than the one before it (night trips need
 * the "+1 gün" mark). Index 0 is never wrong. Stops with missing times are skipped.
 */
export function scheduleClockErrors(
  departureTime: string, stops: ScheduleClockStop[],
): { arrival: string | null; departure: string | null }[] {
  const none = (): { arrival: string | null; departure: string | null } => ({ arrival: null, departure: null });
  const out = stops.map(none);
  const offsets = scheduleOffsets(departureTime, stops);
  if (!offsets) {
    // Fill what can be judged: walk the stops with the values that parse.
    const base = clockMinutes(departureTime);
    if (base === null) return out;
    let prev = 0;
    for (let i = 1; i < stops.length; i++) {
      const a = clockMinutes(stops[i].arrival);
      if (a === null) continue;
      const av = a + (stops[i].arrivalNextDay ? 1440 : 0) - base;
      if (av < prev) out[i].arrival = CLOCK_ORDER_MESSAGE; else prev = av;
      if (i === stops.length - 1) continue;
      const d = clockMinutes(stops[i].departure);
      if (d === null) continue;
      const dv = d + (stops[i].departureNextDay ? 1440 : 0) - base;
      if (dv < prev) out[i].departure = CLOCK_ORDER_MESSAGE; else prev = dv;
    }
    return out;
  }
  let prev = 0;
  for (let i = 1; i < offsets.length; i++) {
    if (offsets[i].arrivalOffsetMinutes < prev) out[i].arrival = CLOCK_ORDER_MESSAGE; else prev = offsets[i].arrivalOffsetMinutes;
    if (i === offsets.length - 1) continue;
    if (offsets[i].departureOffsetMinutes < prev) out[i].departure = CLOCK_ORDER_MESSAGE; else prev = offsets[i].departureOffsetMinutes;
  }
  return out;
}

/** Fare table sanity check mirroring backend TripRules.validateFares; returns an error text or null. */
export function validateFares(stopCount: number, fares: TripFareInput[]): string | null {
  const seen = new Set<string>();
  let full = false;
  for (const f of fares) {
    if (!(f.price > 0)) return 'Fiyat 0dan büyük olmalı.';
    if (f.fromSeq >= f.toSeq || f.toSeq > stopCount - 1) return `Geçersiz fiyat aralığı ${f.fromSeq}->${f.toSeq}.`;
    const k = `${f.fromSeq}>${f.toSeq}`;
    if (seen.has(k)) return `Tekrar eden fiyat ${k}.`;
    seen.add(k);
    if (f.fromSeq === 0 && f.toSeq === stopCount - 1) full = true;
  }
  return full ? null : 'Tüm güzergah için fiyat gerekli.';
}

const ERROR_TEXT: Record<string, string> = {
  BUS_SALES_DISABLED: 'Otobüs bileti satışı henüz açık değil.',
  UNSCHEDULED_AUTHORIZATION: UNSCHEDULED_AUTHORIZATION_MESSAGE,
  SEAT_TAKEN: 'Seçilen koltuk az önce satıldı. Başka koltuk seçin.',
  SEAT_GENDER_CONFLICT: SEAT_GENDER_CONFLICT_TEXT,
  KVKK_CONSENT_REQUIRED: KVKK_CONSENT_ERROR,
  INVALID_CONTACT: 'İletişim bilgileri geçersiz. Telefon ve e-posta adresini kontrol edin.',
  CANCEL_REASON_REQUIRED: 'Satılmış bileti olan seferi iptal etmek için neden yazın. Tüm biletler tam iade edilir.',
  TRIP_DEPARTED: 'Kalkışı geçmiş sefer iptal edilemez.',
  BUS_DEPARTED: 'Otobüs kalkış yaptı, bilet iptal edilemez.',
  SALES_CLOSED: 'Bu sefer için bilet satışı kapandı.',
  PARTNER_NOT_SELLABLE: 'Bu firmanın seferi şu an satışa kapalı.',
  INVALID_SEAT: 'Geçersiz koltuk.',
  SEGMENT_NOT_OFFERED: 'Bu güzergah için fiyat yok.',
  ADMIN_CANNOT_PURCHASE: 'Platform yöneticisi hesabı ile satın alma yapılamaz.',
  COMMISSION_RATE_MISSING: SALES_CLOSED_MESSAGE,
  INVALID_IDENTITY: 'Yolcu kimlik bilgileri geçersiz. T.C. kimlik no veya pasaport ve uyruk bilgisini kontrol edin.',
  DUPLICATE_IDENTITY: 'Aynı kimlik bilgisi bir biletleme içinde iki kez kullanılamaz.',
  GUARDIAN_REQUIRED: '18 yaşından küçük yolcu için veli adı ve telefonu gerekli.',
  INVALID_BIRTH_DATE: 'Yolcunun doğum tarihi geçersiz.',
  SCHEDULE_CODE_TAKEN: 'Bu plan kodu zaten kullanılıyor. Başka bir kod seçin.',
  INVALID_SCHEDULE: 'Plan bilgileri geçersiz: gün seçimi, tarih aralığı, kaç gün ileri ve durak saatlerini kontrol edin.',
};

/** Trip rule errors share INVALID_STOPS / INVALID_FARES; the backend text tells which rule failed (F71). */
const TRIP_RULE_TEXT: [RegExp, string][] = [
  [/Stop times must increase/i, 'Durak saatleri güzergah boyunca ileri gitmeli: bir durak bir önceki duraktan önce olamaz. Gece seferlerinde ertesi günün tarihini seçin.'],
  [/Departure is before arrival/i, 'Bir durakta kalkış saati varış saatinden önce olamaz.'],
  [/first departure must be in the future/i, 'İlk kalkış gelecekte olmalı.'],
  [/at least two stops/i, 'Sefer en az iki duraktan oluşmalı.'],
  [/terminal cannot appear twice/i, 'Aynı durak bir seferde iki kez kullanılamaz.'],
  [/fare for the full route is required/i, 'Tüm güzergah (ilk duraktan son durağa) için fiyat zorunlu.'],
  [/Duplicate fare/i, 'Aynı durak ikilisi için birden fazla fiyat girilmiş.'],
  [/published trips/i, 'Yayında seferi olan otobüsün koltuk düzeni değiştirilemez.'],
  [/Bus is not active/i, 'Otobüs pasif, önce etkinleştirin.'],
  [/Unknown or inactive terminal/i, 'Durak bulunamadı veya pasif.'],
];

export function busErrorMessage(err: unknown, fallback: string): string {
  const conn = connectionErrorText(err);
  if (conn) return conn;
  const code = err instanceof ApiError ? err.code : null;
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code];
  const message = err instanceof Error ? err.message : '';
  const rule = message ? TRIP_RULE_TEXT.find(([re]) => re.test(message)) : undefined;
  return rule?.[1] || (message ? friendlyFieldError(message) : '') || fallback;
}

/**
 * Partner trip list order: upcoming published trips first, soonest first (with a weekly timetable the next departure
 * must be on top, not 30 days away), then cancelled or past trips, most recent first. Does not mutate the input.
 * Departure times are offsetless Europe/Istanbul local times, compared as strings (same format for every trip).
 */
export function sortTripsForPartner<T extends { status: string; stops: { departureAt: string | null }[] }>(
  trips: T[], nowLocal: string,
): T[] {
  const dep = (t: T) => t.stops[0]?.departureAt ?? '';
  const upcoming = (t: T) => t.status === 'PUBLISHED' && dep(t) >= nowLocal;
  return [...trips].sort((a, b) => {
    const ua = upcoming(a), ub = upcoming(b);
    if (ua !== ub) return ua ? -1 : 1;
    return ua ? dep(a).localeCompare(dep(b)) : dep(b).localeCompare(dep(a));
  });
}

/** Current Europe/Istanbul wall time as "yyyy-MM-ddTHH:mm:ss" (fixed UTC+3, no DST), for sortTripsForPartner. */
/** s3-otobus-firmasi-3 (4): the first departure (Istanbul local) is at or before now. */
export function tripDeparted(t: Pick<Trip, 'stops'>, nowLocal: string): boolean {
  const dep = t.stops[0]?.departureAt;
  return !!dep && dep.slice(0, 19) <= nowLocal;
}

export function istanbulNowLocal(nowMs: number = Date.now()): string {
  return new Date(nowMs + 3 * 3600_000).toISOString().slice(0, 19);
}

/** Clock of a stop for panel lists; a stop on a later day than the first departure gets "+1" like the customer pages (contract 4.3). */
export function stopClockWithDay(stopIso: string | null | undefined, firstIso: string | null | undefined): string {
  const clock = formatClock(stopIso);
  if (!clock) return '';
  const day = (stopIso ?? '').slice(0, 10);
  const first = (firstIso ?? '').slice(0, 10);
  if (!day || !first || day <= first) return clock;
  const diff = Math.round((Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10))
    - Date.UTC(+first.slice(0, 4), +first.slice(5, 7) - 1, +first.slice(8, 10))) / 86_400_000);
  return `${clock} +${diff}`;
}

function isoDayPlus(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The panel trip list opens on the next 14 days: today to today + 13 (14 days). */
export function defaultTripRange(nowLocal: string): { from: string; to: string } {
  const from = nowLocal.slice(0, 10);
  return { from, to: isoDayPlus(from, 13) };
}

/** Trips whose first departure day lies in from..to (inclusive, empty bound = open). */
export function filterTripsByRange<T extends { stops: { departureAt: string | null }[] }>(trips: T[], from: string, to: string): T[] {
  return trips.filter(t => {
    const day = (t.stops[0]?.departureAt ?? '').slice(0, 10);
    if (!day) return false;
    return (!from || day >= from) && (!to || day <= to);
  });
}

/** Groups trips by the day of the first departure, keeping the order of the input (already sorted). */
export function groupTripsByDay<T extends { stops: { departureAt: string | null }[] }>(trips: T[]): { day: string; trips: T[] }[] {
  const out: { day: string; trips: T[] }[] = [];
  for (const t of trips) {
    const day = (t.stops[0]?.departureAt ?? '').slice(0, 10);
    const last = out[out.length - 1];
    if (last && last.day === day) last.trips.push(t); else out.push({ day, trips: [t] });
  }
  return out;
}

/** "31.12.2026" from an ISO day. */
export function formatTripDay(day: string): string {
  const m = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : day;
}
/**
 * Trip list line (feedback s3: Bolu showed only its departure): the first stop with its departure, the last with its
 * arrival, a stop in between with both when they differ. "Ankara 08:00 > Bolu var. 10:10, kalk. 10:25 > İstanbul var. 13:30".
 */
export function tripStopsText(stops: { city: string | null; arrivalAt?: string | null; departureAt?: string | null }[]): string {
  const first = stops[0]?.departureAt;
  return stops.map((st, i) => {
    const s = { ...st, city: st.city ?? '' };
    const arr = stopClockWithDay(s.arrivalAt, first), dep = stopClockWithDay(s.departureAt, first);
    if (i === 0) return `${s.city} ${dep || arr}`.trim();
    if (i === stops.length - 1) return `${s.city} var. ${arr || dep}`.trim();
    if (arr && dep && arr !== dep) return `${s.city} var. ${arr}, kalk. ${dep}`;
    return `${s.city} ${dep || arr}`.trim();
  }).join(' > ');
}

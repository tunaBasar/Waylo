/**
 * Flight offers, orders and supplier balance (FLIGHT-SUPPLIER-CONTRACT.md).
 * Pure helpers live at the bottom so tests can import them without the api dependency.
 */
import type { FareDay } from './flight-fares';
import { DUFFEL_ERROR_MESSAGES } from './flight-duffel';
import { PARTY_ERROR_MESSAGES } from './flight-party';
import type { CancelQuote, DuffelSegment, FareCondition, OfferBaggage } from './flight-duffel';
import type { OfferExtras, SearchCabin } from './flight-extras';
import { api, ADMIN_CANNOT_PURCHASE_MESSAGE, SALES_CLOSED_MESSAGE } from './api';

// ── Types ───────────────────────────────────────────────────────────────────

export interface FlightOffer {
  offerId: string;
  supplier: string;
  flightNumber: string;
  airline: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
  cabin: string;
  currency: string;
  /** per-passenger price */
  totalAmount: number;
  availableSeats: number | null;
  expiresAt: string;
  /** passengers the price was computed for (1..9) */
  adults: number;
  /** totalAmount x adults */
  groupTotal: number;
  /** FLIGHT-CHILDREN-CONTRACT 1: children and lap infants the offer was priced for; groupTotal is for everyone */
  children?: number;
  infants?: number;
  /** DUFFEL-ADAPTER-CONTRACT 2.5: nullable, INTERNAL fills only segments (one direct segment) and international=false */
  segments?: DuffelSegment[] | null;
  stops?: number | null;
  durationMinutes?: number | null;
  airlineIata?: string | null;
  airlineLogoUrl?: string | null;
  conditionsOfCarriageUrl?: string | null;
  international?: boolean | null;
  baggage?: OfferBaggage | null;
  refund?: FareCondition | null;
  change?: FareCondition | null;
  supplierCurrency?: string | null;
  supplierTotal?: number | null;
  fxRate?: number | null;
  fxDate?: string | null;
  testAirline?: boolean | null;
  /** true on the Duffel test API: no real ticket is issued */
  testMode?: boolean | null;
  /** subset of BIRTH_DATE, GENDER, EMAIL, PHONE, PASSPORT */
  passengerFields?: string[] | null;
}

export interface FlightOrderRequest {
  offerId: string;
  seatNumber?: string;
  passengerFirstName: string;
  passengerLastName: string;
  /** identity (SHGM): TCKN, or passport + nationality; personal data, never persisted */
  identityType?: 'TCKN' | 'PASSPORT';
  identityNumber?: string;
  nationality?: string;
  promoCode?: string;
  /** DUFFEL offers only (contract section 5): sent exactly when the offer's passengerFields ask for them */
  passengerGender?: string;
  passengerBirthDate?: string;
  passengerEmail?: string;
  passengerPhone?: string;
  passportNumber?: string;
  passportCountry?: string;
  passportExpiry?: string;
  /** DUFFEL offers only (SEAT-MAP-CONTRACT 6.3, D112 3): optional seats, at most one per segment and passenger */
  seats?: { segmentIndex: number; designator: string; passengerIndex?: number }[];
  /** DUFFEL offers only (DUFFEL-PASSENGERS-BAGS-CONTRACT 2): extra bags */
  bags?: { id: string; quantity: number }[];
}

/** One passenger of a group booking (FLIGHT-SUPPLIER-CONTRACT.md 10.2); identity is personal data, never persisted. */
export interface FlightPassengerInput {
  firstName: string;
  lastName: string;
  identityType: 'TCKN' | 'PASSPORT';
  identityNumber: string;
  nationality?: string;
  seatNumber?: string;
  /** FLIGHT-CHILDREN-CONTRACT 2: passenger type, birth date (children and infants) and the lap adult's index of an infant. */
  type?: 'ADULT' | 'CHILD' | 'INFANT';
  birthDate?: string;
  infantOf?: number;
}

export interface FlightOrderResponse {
  id: string;
  status: string;
  totalAmount: number;
  currency: string;
  holdExpiresAt: string | null;
}

export interface AvailableSeat {
  id: string;
  flightNumber: string;
  seatNumber: string;
  seatType: string;
  price: number;
  available: boolean;
}

export interface SupplierAccount {
  supplier: string;
  currency: string;
  balance: number;
  updatedAt: string;
}

export interface SupplierLedgerRow {
  id: string;
  entryType: 'TOPUP' | 'TICKET_PAYOUT' | 'REFUND_CREDIT' | 'ADJUSTMENT';
  amount: number;
  balanceAfter: number;
  currency: string;
  orderId: string | null;
  orderItemId: string | null;
  reference: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface SupplierLedgerPage {
  items: SupplierLedgerRow[];
  total: number;
  page: number;
  size: number;
}

// ── API functions ───────────────────────────────────────────────────────────

const enc = encodeURIComponent;

/** Children and infant ages of a search (FLIGHT-CHILDREN-CONTRACT 1); absent or empty = adults only. */
export type PartyAges = { childAges?: number[]; infantAges?: number[] };

export const agesQuery = (a: PartyAges | undefined): Record<string, string> => ({
  ...(a?.childAges && a.childAges.length > 0 ? { childAges: a.childAges.join(',') } : {}),
  ...(a?.infantAges && a.infantAges.length > 0 ? { infantAges: a.infantAges.join(',') } : {}),
});

/** `partial` is true when the X-Waylo-Partial header says a paid supplier did not answer (INTERNAL offers still came back). */
export async function searchFlightOffers(params: { from: string; to: string; date: string; adults?: number; cabin?: SearchCabin } & PartyAges): Promise<{ data: FlightOffer[]; partial: boolean }> {
  const qs = new URLSearchParams({ from: params.from, to: params.to, date: params.date, adults: String(parseAdults(params.adults)), ...agesQuery(params), ...(params.cabin ? { cabin: params.cabin } : {}) }).toString();
  const res = await api.getWithHeader<FlightOffer[]>(`/api/flight-offers?${qs}`, 'X-Waylo-Partial');
  return { data: res.body.data, partial: !!res.header };
}

/** Two step cancel of a ticketed DUFFEL item (contract 3.5): the quote first, then the confirm of exactly that quote. */
export function getCancelQuote(orderId: string, itemId: string): Promise<{ data: CancelQuote }> {
  return api.get<CancelQuote>(`/api/orders/${enc(orderId)}/items/${enc(itemId)}/cancel-quote`);
}

export function confirmItemCancel(orderId: string, itemId: string, quoteId: string): Promise<{ data: unknown }> {
  return api.post<unknown>(`/api/orders/${enc(orderId)}/items/${enc(itemId)}/cancel`, { quoteId });
}

/** HOTEL, CAR and BUS items cancel at once (ITEM-CANCEL-CONTRACT 1.2): no quote id, the body is optional. */
export function cancelItemNow(orderId: string, itemId: string): Promise<{ data: unknown }> {
  return api.post<unknown>(`/api/orders/${enc(orderId)}/items/${enc(itemId)}/cancel`, {});
}

export function getFlightCalendar(params: { from: string; to: string; start: string; days?: number; adults?: number; cabin?: SearchCabin } & PartyAges): Promise<{ data: FareDay[] }> {
  const qs = new URLSearchParams({ from: params.from, to: params.to, start: params.start, days: String(params.days ?? 7), adults: String(parseAdults(params.adults)), ...agesQuery(params), ...(params.cabin ? { cabin: params.cabin } : {}) }).toString();
  return api.get<FareDay[]>(`/api/flight-offers/calendar?${qs}`);
}

export function getFlightOffer(offerId: string, adults = 1, ages?: PartyAges): Promise<{ data: FlightOffer }> {
  return api.get<FlightOffer>(`/api/flight-offers/${enc(offerId)}?${new URLSearchParams({ adults: String(parseAdults(adults)), ...agesQuery(ages) }).toString()}`);
}

export function getAvailableSeats(flightNumber: string): Promise<{ data: AvailableSeat[] }> {
  return api.get<AvailableSeat[]>(`/api/seat-inventory/seats/${enc(flightNumber)}/available`);
}

/** Duffel seat map of an offer (SEAT-MAP-CONTRACT 6.2); `segments: []` = no map from the airline. */
export function getOfferSeatMap(offerId: string): Promise<{ data: import('./seat-map').OfferSeatMap }> {
  return api.get<import('./seat-map').OfferSeatMap>(`/api/flight-offers/${enc(offerId)}/seat-map`);
}

/** Extra bags of a Duffel offer (DUFFEL-PASSENGERS-BAGS-CONTRACT 2); `bags: []` = none. */
export function getOfferExtras(offerId: string): Promise<{ data: OfferExtras }> {
  return api.get<OfferExtras>(`/api/flight-offers/${enc(offerId)}/extras`);
}

/** Every seat of the flight, occupied ones too (SEAT-MAP-CONTRACT.md). */
export function getAllSeats(flightNumber: string): Promise<{ data: AvailableSeat[] }> {
  return api.get<AvailableSeat[]>(`/api/seat-inventory/seats/${enc(flightNumber)}`);
}

export function postFlightOrder(body: FlightOrderRequest): Promise<{ data: FlightOrderResponse }> {
  return api.post<FlightOrderResponse>('/api/orders/flight', body);
}

/** 2+ passengers: package order with one FLIGHT item. */
export function postFlightGroupOrder(offerId: string, flightPassengers: FlightPassengerInput[], promoCode?: string): Promise<{ data: FlightOrderResponse }> {
  return api.post<FlightOrderResponse>('/api/orders/package', {
    items: [{ vertical: 'FLIGHT', offerId, flightPassengers }],
    ...(promoCode ? { promoCode } : {}),
  });
}

/** Duffel offer for 2+ adults (D112 3): package order with one FLIGHT item carrying the passengers, seats and bags. */
export function postDuffelGroupOrder(body: {
  offerId: string; flightPassengers: Record<string, string>[]; seats?: FlightOrderRequest['seats']; bags?: FlightOrderRequest['bags'];
}, promoCode?: string): Promise<{ data: FlightOrderResponse }> {
  return api.post<FlightOrderResponse>('/api/orders/package', {
    items: [{ vertical: 'FLIGHT', ...body }],
    ...(promoCode ? { promoCode } : {}),
  });
}

export function getSupplierAccounts(): Promise<{ data: SupplierAccount[] }> {
  return api.get<SupplierAccount[]>('/api/admin/supplier-accounts');
}

export function topUpSupplier(supplier: string, body: { amount: number; currency: string; reference: string; idempotencyKey: string }): Promise<{ data: SupplierAccount }> {
  return api.post<SupplierAccount>(`/api/admin/supplier-accounts/${enc(supplier)}/topups`, body);
}

export function getSupplierLedger(supplier: string, page = 0, size = 20): Promise<{ data: SupplierLedgerPage }> {
  return api.get<SupplierLedgerPage>(`/api/admin/supplier-accounts/${enc(supplier)}/ledger?page=${page}&size=${size}`);
}

export function getLateDuffelTickets(): Promise<{ data: import('./duffel-tickets').LateTicket[] }> {
  return api.get<import('./duffel-tickets').LateTicket[]>('/api/admin/duffel-tickets');
}

export function cancelLateDuffelTicket(holdId: string): Promise<{ data: { holdId: string; status: string } }> {
  return api.post<{ holdId: string; status: string }>(`/api/admin/duffel-tickets/${enc(holdId)}/cancel-at-duffel`, {});
}

// ── Pure helpers ────────────────────────────────────────────────────────────

export const CABIN_LABEL: Record<string, string> = {
  ECONOMY: 'Ekonomi',
  PREMIUM_ECONOMY: 'Premium Ekonomi',
  BUSINESS: 'Business',
  FIRST: 'First',
};

export const LEDGER_TYPE_LABEL: Record<string, string> = {
  TOPUP: 'Bakiye yükleme',
  TICKET_PAYOUT: 'Bilet ödemesi',
  REFUND_CREDIT: 'Tedarikçi iadesi',
  ADJUSTMENT: 'Düzeltme',
};

export const DUPLICATE_IDENTITY_MESSAGE = 'Aynı kimlik numarası birden fazla yolcuda kullanılamaz.';

const ERROR_MESSAGES: Record<string, string> = {
  COMMISSION_RATE_MISSING: SALES_CLOSED_MESSAGE,
  OFFER_EXPIRED: 'Teklifin süresi doldu, lütfen yeniden arama yapın.',
  INVALID_OFFER: 'Teklif geçersiz, lütfen yeniden arama yapın.',
  FARE_CHANGED: 'Ücret değişti, lütfen yeniden arama yapın.',
  NO_SEAT_AVAILABLE: 'Bu kabinde yeterli boş koltuk kalmadı.',
  PASSENGER_COUNT_UNSUPPORTED: 'En fazla 9 yolcu seçilebilir.',
  DUPLICATE_IDENTITY: DUPLICATE_IDENTITY_MESSAGE,
  DUPLICATE_SEAT: 'Aynı koltuk iki yolcuya seçilemez.',
  SEAT_ALREADY_RESERVED: 'Seçilen koltuk başka bir yolcu tarafından alındı, başka koltuk seçin.',
  SEAT_CABIN_MISMATCH: 'Seçilen koltuk bu teklifin kabininde değil.',
  FLIGHT_NOT_BOOKABLE: 'Bu uçuş satışa kapalı.',
  FLIGHT_SELLER_NOT_CONFIGURED: 'Uçuş satışı şu an açık değil.',
  ADMIN_CANNOT_PURCHASE: ADMIN_CANNOT_PURCHASE_MESSAGE,
  SUPPLIER_BALANCE_INSUFFICIENT: 'Tedarikçi bakiyesi yetersiz.',
  SUPPLIER_CURRENCY_MISMATCH: 'Para birimi tedarikçi hesabıyla uyuşmuyor.',
  VALIDATION_ERROR: 'Girdiğiniz bilgileri kontrol edin.',
  ...DUFFEL_ERROR_MESSAGES,
  ...PARTY_ERROR_MESSAGES,
};

/** Customer-facing message for a flight API error code, falling back to `fallback`. */
export function flightErrorMessage(code: string | null | undefined, fallback: string): string {
  return (code && ERROR_MESSAGES[code]) || fallback;
}

/** Offer codes after which the customer must search again. */
export function mustSearchAgain(code: string | null | undefined): boolean {
  return code === 'OFFER_EXPIRED' || code === 'INVALID_OFFER' || code === 'FARE_CHANGED' || code === 'SCHEDULE_CHANGED';
}

export const MAX_FLIGHT_ADULTS = 9;

/** Passenger count from a URL param / number: integer clamped to 1..9, junk or missing = 1. */
export function parseAdults(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\s*\d+\s*$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_FLIGHT_ADULTS, Math.max(1, Math.floor(n)));
}

const moneyText = (v: number, currency: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v);

/** "2 yolcu: 3.300,00 TRY" for the group total; empty for a single passenger. */
export function groupTotalText(adults: number, groupTotal: number, currency: string): string {
  return adults > 1 ? `${adults} yolcu: ${moneyText(groupTotal, currency)}` : '';
}

/** Cart label of a flight booking: "WD5335 IST -> AYT, 2 yolcu". */
export function flightCartLabel(o: { flightNumber: string; departureAirport: string; arrivalAirport: string }, adults: number): string {
  return `${o.flightNumber} ${o.departureAirport} -> ${o.arrivalAirport}, ${adults} yolcu`;
}

/** Seats a passenger may pick: priced at most the per-passenger price. */
export function seatsUpToPrice(seats: AvailableSeat[], maxPrice: number): AvailableSeat[] {
  return seats.filter(s => s.price <= maxPrice);
}

/** A seat chosen for another passenger (index) is not selectable. */
export function seatTakenByOther(chosen: string[], index: number, seatNumber: string): boolean {
  return chosen.some((s, i) => i !== index && s !== '' && s === seatNumber);
}

/** Seconds left until an ISO instant, never negative. */
export function secondsLeft(expiresAt: string, now: number): number {
  const ms = new Date(expiresAt).getTime() - now;
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
}

/** m:ss for a countdown. */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Names as on the ID: letters (any script), space, apostrophe, hyphen. Mirrors the backend rule. */
export function isValidPassengerName(name: string): boolean {
  const v = name.trim();
  return v.length > 0 && v.length <= 80 && /^[\p{L} '-]+$/u.test(v);
}

/** Idempotency key for an admin top-up form submission. */
export function newIdempotencyKey(): string {
  return `topup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Cabins present in the seat list that match the offered cabin, sorted by seat number (row then letter). */
export function seatsForCabin(seats: AvailableSeat[], cabin: string): AvailableSeat[] {
  return seats
    .filter(s => s.available && s.seatType === cabin)
    .sort((a, b) => {
      const ra = parseInt(a.seatNumber, 10), rb = parseInt(b.seatNumber, 10);
      return ra - rb || a.seatNumber.localeCompare(b.seatNumber);
    });
}

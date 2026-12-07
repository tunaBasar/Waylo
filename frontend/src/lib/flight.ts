/**
 * Flight offers, orders and supplier balance (FLIGHT-SUPPLIER-CONTRACT.md).
 * Pure helpers live at the bottom so tests can import them without the api dependency.
 */
import type { FareDay } from './flight-fares';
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
  availableSeats: number;
  expiresAt: string;
  /** passengers the price was computed for (1..9) */
  adults: number;
  /** totalAmount x adults */
  groupTotal: number;
}

export interface FlightOrderRequest {
  offerId: string;
  seatNumber?: string;
  passengerFirstName: string;
  passengerLastName: string;
  /** identity (SHGM): TCKN, or passport + nationality; personal data, never persisted */
  identityType: 'TCKN' | 'PASSPORT';
  identityNumber: string;
  nationality?: string;
  promoCode?: string;
}

/** One passenger of a group booking (FLIGHT-SUPPLIER-CONTRACT.md 10.2); identity is personal data, never persisted. */
export interface FlightPassengerInput {
  firstName: string;
  lastName: string;
  identityType: 'TCKN' | 'PASSPORT';
  identityNumber: string;
  nationality?: string;
  seatNumber?: string;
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

export function searchFlightOffers(params: { from: string; to: string; date: string; adults?: number }): Promise<{ data: FlightOffer[] }> {
  const qs = new URLSearchParams({ from: params.from, to: params.to, date: params.date, adults: String(parseAdults(params.adults)) }).toString();
  return api.get<FlightOffer[]>(`/api/flight-offers?${qs}`);
}

export function getFlightCalendar(params: { from: string; to: string; start: string; days?: number; adults?: number }): Promise<{ data: FareDay[] }> {
  const qs = new URLSearchParams({ from: params.from, to: params.to, start: params.start, days: String(params.days ?? 7), adults: String(parseAdults(params.adults)) }).toString();
  return api.get<FareDay[]>(`/api/flight-offers/calendar?${qs}`);
}

export function getFlightOffer(offerId: string, adults = 1): Promise<{ data: FlightOffer }> {
  return api.get<FlightOffer>(`/api/flight-offers/${enc(offerId)}?adults=${parseAdults(adults)}`);
}

export function getAvailableSeats(flightNumber: string): Promise<{ data: AvailableSeat[] }> {
  return api.get<AvailableSeat[]>(`/api/seat-inventory/seats/${enc(flightNumber)}/available`);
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

export function getSupplierAccounts(): Promise<{ data: SupplierAccount[] }> {
  return api.get<SupplierAccount[]>('/api/admin/supplier-accounts');
}

export function topUpSupplier(supplier: string, body: { amount: number; currency: string; reference: string; idempotencyKey: string }): Promise<{ data: SupplierAccount }> {
  return api.post<SupplierAccount>(`/api/admin/supplier-accounts/${enc(supplier)}/topups`, body);
}

export function getSupplierLedger(supplier: string, page = 0, size = 20): Promise<{ data: SupplierLedgerPage }> {
  return api.get<SupplierLedgerPage>(`/api/admin/supplier-accounts/${enc(supplier)}/ledger?page=${page}&size=${size}`);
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
};

/** Customer-facing message for a flight API error code, falling back to `fallback`. */
export function flightErrorMessage(code: string | null | undefined, fallback: string): string {
  return (code && ERROR_MESSAGES[code]) || fallback;
}

/** Offer codes after which the customer must search again. */
export function mustSearchAgain(code: string | null | undefined): boolean {
  return code === 'OFFER_EXPIRED' || code === 'INVALID_OFFER' || code === 'FARE_CHANGED';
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

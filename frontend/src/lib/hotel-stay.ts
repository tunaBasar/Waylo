/**
 * Hotel stay search, validation, and API client.
 *
 * Pure functions are free of browser globals so they can be unit tested with Node.
 */
import { api } from '@/lib/api';
import type { Hotel } from '@/lib/types';
import type { MealPlan, CancellationPolicy } from '@/lib/partner';
import { roomsExceedAdultsText, roomsForParty, roomsNeededText, type RoomGuests } from '@/lib/rooms';
import type { TFn } from '@/lib/i18n';
import { dayMonthYearText } from '@/lib/short-date';

/** Turkish default of `t` (type-only import above: the node test stitches this file without the i18n module). */
const stayTrT: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (all, name: string) => (values && name in values ? String(values[name]) : all));

export interface StayQuery {
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
  childrenAges: number[];
} // dates are ISO yyyy-mm-dd

export interface NightlyRate {
  stayDate: string;
  amount: number;
  currency: string;
}

export interface AvailableOffer {
  roomTypeId: string;
  roomTypeCode: string;
  roomTypeName: string;
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  ratePlanId: string;
  ratePlanCode: string;
  ratePlanName: string;
  mealPlan: MealPlan;
  cancellationPolicy: CancellationPolicy;
  freeCancellationDaysBefore: number | null;
  nights: number;
  rooms: number;
  occupancy: number;
  /** PERSONA-FIXES 13.2: who sleeps in which room (room order); absent on an old server. `nightly[].amount` is for all rooms. */
  roomGuests?: RoomGuests[] | null;
  currency: string;
  totalAmount: number;
  nightly: NightlyRate[];
}

export interface Availability {
  hotelId: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: number;
  adults: number;
  childrenAges: number[];
  occupancy: number;
  offers: AvailableOffer[];
  emptyReason?: EmptyReason | null;
  nextAvailableCheckIn?: string | null;
}

export interface EmptyReason {
  code: 'NO_STOCK' | 'NO_PRICE_FOR_OCCUPANCY' | 'NO_ROOM_TYPE_FOR_GROUP';
  date: string | null;
  /** NO_ROOM_TYPE_FOR_GROUP only: the most guests one room takes and the rooms free on every night (PERSONA-FIXES 9.2). */
  largestRoomGuests?: number | null;
  freeRooms?: number | null;
  /** NO_ROOM_TYPE_FOR_GROUP only (13.3): fewest rooms (at most 10, at most the adults) that fit the group, null when none helps. */
  roomsNeeded?: number | null;
}

/** Customer-facing sentence for an empty availability result (Turkish unless `t` is given). */
export function emptyReasonText(r: EmptyReason | null | undefined, t: TFn = stayTrT, locale = 'tr-TR'): string {
  if (!r) return t('Bu tarihlerde uygun oda yok');
  switch (r.code) {
    case 'NO_STOCK': return r.date ? t('Bu tarihlerde oda kalmadı ({date})', { date: dayMonthYearText(r.date, locale) }) : t('Bu tarihlerde oda kalmadı');
    case 'NO_PRICE_FOR_OCCUPANCY': return r.date
      ? t('Bu kişi sayısı için fiyat tanımlı değil ({date})', { date: dayMonthYearText(r.date, locale) }) : t('Bu kişi sayısı için fiyat tanımlı değil');
    case 'NO_ROOM_TYPE_FOR_GROUP': {
      if (typeof r.roomsNeeded === 'number' && r.roomsNeeded >= 2) return roomsNeededText(r.roomsNeeded, t);
      const largest = r.largestRoomGuests || null;
      const free = typeof r.freeRooms === 'number' ? r.freeRooms : null;
      if (largest && free != null) {
        return t('Bu grup için uygun oda tipi yok. En büyük oda {count} kişilik, bu tarihlerde {rooms} oda boş.', { count: largest, rooms: free });
      }
      if (largest) return t('Bu grup için uygun oda tipi yok. En büyük oda {count} kişilik.', { count: largest });
      if (free != null) return t('Bu grup için uygun oda tipi yok. Bu tarihlerde {count} oda boş.', { count: free });
      return t('Bu grup için uygun oda tipi yok');
    }
  }
}

/** Shifts a stay so it starts on newCheckIn and keeps the same number of nights. */
export function shiftStay(q: { checkIn: string; checkOut: string }, newCheckIn: string): { checkIn: string; checkOut: string } {
  const nights = Math.round((Date.parse(q.checkOut) - Date.parse(q.checkIn)) / 86_400_000);
  const out = new Date(Date.parse(newCheckIn) + nights * 86_400_000).toISOString().slice(0, 10);
  return { checkIn: newCheckIn, checkOut: out };
}

export interface Quote {
  quoteId: string;
  hotelId: string;
  roomTypeId: string;
  roomTypeCode: string;
  roomTypeName: string;
  ratePlanId: string;
  ratePlanCode: string;
  ratePlanName: string;
  mealPlan: MealPlan;
  cancellationPolicy: CancellationPolicy;
  freeCancellationDaysBefore: number | null;
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: number;
  adults: number;
  childrenAges: number[];
  occupancy: number;
  roomGuests?: RoomGuests[] | null;
  currency: string;
  totalAmount: number;
  nightly: NightlyRate[];
  createdAt: string;
  expiresAt: string;
  expired: boolean;
}

export const MAX_NIGHTS = 30;

/**
 * Today as the Europe/Istanbul calendar day (yyyy-mm-dd), whatever the device time zone is.
 * The backend validates business dates against Istanbul today; Turkey is fixed UTC+3 (no DST since 2016).
 */
export function todayIso(now: Date = new Date()): string {
  return new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

/** Add N days to an ISO yyyy-mm-dd date. Pure, UTC-safe calendar arithmetic. */
export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  const yy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/** Number of nights between checkIn and checkOut (both yyyy-mm-dd). */
export function nightsBetween(checkIn: string, checkOut: string): number {
  const [y1, m1, d1] = checkIn.split('-').map(Number);
  const [y2, m2, d2] = checkOut.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return (b - a) / (24 * 60 * 60 * 1000);
}

/**
 * Validate a StayQuery. Returns a Turkish error message string, or null when valid.
 *
 * Rules:
 * - Both dates are valid ISO yyyy-mm-dd strings.
 * - checkIn >= today.
 * - 1..30 nights.
 * - rooms 1..10, adults 1..20, both integers, never more rooms than adults.
 * - childrenAges length <= 10, each integer 0..17.
 */
export function validateStay(q: StayQuery, today: string = todayIso(), t: TFn = stayTrT): string | null {
  // Validate date format
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(q.checkIn)) return t('Giriş tarihi geçerli bir tarih formatında olmalı.');
  // PERSONA-FIXES 9.2: no check-out date, the page asks for it
  if (!q.checkOut) return t('Çıkış tarihini seçin.');
  if (!dateRegex.test(q.checkOut)) return t('Çıkış tarihi geçerli bir tarih formatında olmalı.');

  // Validate checkIn >= today
  if (q.checkIn < today) return t('Giriş tarihi bugünden önce olamaz.');

  // Validate nights
  const nights = nightsBetween(q.checkIn, q.checkOut);
  if (nights <= 0) return t('Çıkış tarihi giriş tarihinden sonra olmalıdır.');
  if (nights > MAX_NIGHTS) return t('En fazla {count} gece seçilebilir.', { count: MAX_NIGHTS });

  // Validate rooms and adults (PERSONA-FIXES 9.2: one sentence for both limits)
  if (Number.isInteger(q.rooms) && Number.isInteger(q.adults) && (q.rooms > 10 || q.adults > 20)) return t('En fazla 10 oda ve 20 yetişkin seçebilirsiniz.');
  if (!Number.isInteger(q.rooms) || q.rooms < 1 || q.rooms > 10) return t('Oda sayısı 1 ile 10 arasında tam sayı olmalıdır.');

  // Validate adults
  if (!Number.isInteger(q.adults) || q.adults < 1 || q.adults > 20) return t('Yetişkin sayısı 1 ile 20 arasında tam sayı olmalıdır.');

  // PERSONA-FIXES 13.7: every room needs an adult
  if (q.rooms > q.adults) return roomsExceedAdultsText(t);

  // Validate childrenAges
  if (q.childrenAges.length > 10) return t('Çocuk sayısı en fazla 10 olabilir.');
  for (const age of q.childrenAges) {
    if (!Number.isInteger(age) || age < 0 || age > 17) return t('Çocuk yaşları 0 ile 17 arasında tam sayı olmalıdır.');
  }

  return null;
}

/**
 * y9-supheci-3: the rooms below the stay fields always belong to the fields. 'same': the fields show the searched stay,
 * 'search': the fields changed to a valid stay and the page searches again by itself, 'stale': the fields changed to
 * an incomplete stay and the room list closes. Without a shown search nothing is closed.
 */
export type StayDraftState = 'same' | 'search' | 'stale';
export function stayDraftState(draft: StayQuery | null, shown: StayQuery | null, today: string = todayIso()): StayDraftState {
  if (!draft || !shown || stayQueryString(draft) === stayQueryString(shown)) return 'same';
  return validateStay(draft, today) ? 'stale' : 'search';
}

/** Encode a StayQuery as URL search parameters (no leading '?'). */
export function stayQueryString(q: StayQuery): string {
  const params = new URLSearchParams();
  params.set('checkIn', q.checkIn);
  params.set('checkOut', q.checkOut);
  params.set('rooms', String(q.rooms));
  params.set('adults', String(q.adults));
  for (const age of q.childrenAges) {
    params.append('childrenAges', String(age));
  }
  return params.toString();
}

/**
 * Inverse of stayQueryString. Returns null when checkIn or checkOut is missing.
 * Defaults adults=1, rooms from the party (roomsForParty). Non-numeric child ages are ignored.
 */
export function parseStayQuery(params: URLSearchParams): StayQuery | null {
  const checkIn = params.get('checkIn');
  const checkOut = params.get('checkOut');
  if (!checkIn || !checkOut) return null;

  const rooms = parseInt(params.get('rooms') ?? '', 10);
  const adults = parseInt(params.get('adults') ?? '1', 10);
  const childrenAges: number[] = [];
  for (const v of params.getAll('childrenAges')) {
    const n = parseInt(v, 10);
    if (!Number.isNaN(n)) {
      childrenAges.push(n);
    }
  }

  // PERSONA-FIXES 13.5: a link without rooms uses the party default (one room for up to four people)
  const a = Number.isNaN(adults) ? 1 : adults;
  return { checkIn, checkOut, rooms: Number.isNaN(rooms) ? roomsForParty(a, childrenAges.length) : rooms, adults: a, childrenAges };
}

const enc = encodeURIComponent;

export const hotelStayApi = {
  search: (q: StayQuery, filters: { city?: string; minStars?: number; amenities?: string[] } = {}) => {
    const qs = stayQueryString(q);
    const parts: string[] = [qs];
    if (filters.city !== undefined) parts.push(`city=${enc(filters.city)}`);
    if (filters.minStars !== undefined) parts.push(`minStars=${enc(String(filters.minStars))}`);
    if (filters.amenities?.length) parts.push(`amenities=${enc(filters.amenities.join(','))}`);
    return api.get<Hotel[]>(`/api/hotels/search?${parts.join('&')}`);
  },
  availability: (hotelId: string, q: StayQuery) =>
    api.get<Availability>(`/api/hotels/${enc(hotelId)}/availability?${stayQueryString(q)}`),
  createQuote: (body: { hotelId: string; roomTypeId: string; ratePlanId: string } & StayQuery) =>
    api.post<Quote>('/api/quotes', body),
  getQuote: (id: string) =>
    api.get<Quote>(`/api/quotes/${enc(id)}`),
};
/**
 * PERSONA-FIXES 13: several rooms in one booking. Pure helpers, import-free so node tests can load them.
 * Same names and behaviour as the web twin (frontend/src/lib/rooms.ts), keep both the same.
 */
export interface RoomGuest { adults: number; children: number }

export const MAX_PLAN_ROOMS = 10;
export const ROOMS_EXCEED_ADULTS_TEXT = 'Her odada en az bir yetişkin olmalı.';

/** 13.5: the rooms a party needs by default: people divided by 4, rounded up, never more than the adults (at most 10). */
export function roomsForParty(adults: number, children: number): number {
  return Math.min(MAX_PLAN_ROOMS, adults, Math.max(1, Math.ceil((adults + children) / 4)));
}

/** A rooms value kept between 1 and min(10, adults). */
export function clampRooms(rooms: number, adults: number): number {
  return Math.max(1, Math.min(MAX_PLAN_ROOMS, Math.max(1, adults), Math.trunc(rooms) || 1));
}

/** Rooms of a plan or address: the changed value (kept in range) or, without one, the default of the party. */
export function effectiveRooms(rooms: number | null | undefined, adults: number, children: number): number {
  return rooms == null ? roomsForParty(adults, children) : clampRooms(rooms, adults);
}

/** Rooms of an address or link (`rooms` param): 1..10, anything else is no value. */
export function parseRoomsParam(v: string | string[] | undefined): number | null {
  const raw = Array.isArray(v) ? v[0] : v;
  if (!raw || !/^\d{1,2}$/.test(raw.trim())) return null;
  const n = Number(raw);
  return n >= 1 && n <= MAX_PLAN_ROOMS ? n : null;
}

const part = (g: RoomGuest) => `${g.adults} yetişkin${g.children > 0 ? `, ${g.children} çocuk` : ''}`;

/** 13.6: "Her odada 2 yetişkin" when all rooms are equal, else "1. oda: 3 yetişkin, 2. oda: 2 yetişkin"; null below two rooms. */
export function roomSplitText(roomGuests: RoomGuest[] | null | undefined): string | null {
  if (!roomGuests || roomGuests.length < 2) return null;
  const first = roomGuests[0];
  if (roomGuests.every((g) => g.adults === first.adults && g.children === first.children)) return `Her odada ${part(first)}`;
  return roomGuests.map((g, i) => `${i + 1}. oda: ${part(g)}`).join(', ');
}

/** 13.5 result subtitle part: " · 2 oda" from two rooms on, else empty. */
export const roomsSubtitle = (rooms: number): string => (rooms >= 2 ? ` · ${rooms} oda` : '');

/** 13.6: prices per night of a list are for the whole group and say so from two rooms on. */
export const nightlyLabel = (rooms: number): string => (rooms >= 2 ? `${rooms} oda, gecelik` : 'Gecelik');

/** 13.3: the hotel needs more rooms for this group. */
export const roomsNeededText = (n: number): string => `Bu otelde bu kişi sayısı için en az ${n} oda gerekir.`;
export const showWithRoomsText = (n: number): string => `${n} odayla göster`;

/** 13.5: nothing found for the whole group in `rooms` rooms. */
export const plannerNoRoomsText = (rooms: number): string => `Bu dönemde bu kişi sayısı için ${rooms} odada yer bulunamadı.`;
export const searchWithRoomsText = (n: number): string => `${n} odayla ara`;
/** Tab "Otel" and `/hotels`: nothing found for the whole group in `rooms` rooms. */
export const hotelsNoRoomsText = (rooms: number): string => `Bu tarihlerde bu kişi sayısı için ${rooms} odada yer bulunamadı.`;
/**
 * The next room count that can help (13.5): only while more than two people share a room (adults + children > rooms x 2)
 * and rooms < min(10, adults); null otherwise (a couple in one room keeps today's text, no button).
 */
export const nextRooms = (rooms: number, adults: number, children: number): number | null =>
  (adults + children > rooms * 2 && rooms < Math.min(MAX_PLAN_ROOMS, adults) ? rooms + 1 : null);

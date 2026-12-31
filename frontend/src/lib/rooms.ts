/**
 * Several rooms in one booking (PERSONA-FIXES 13). Import-free so node tests can load it; the app twin
 * (mobile) keeps the same names and texts.
 */

export const MAX_ROOMS = 10;

export interface RoomGuests { adults: number; children: number }

/** Default rooms of a party: four people per room, never more than 10 rooms or than the adults (every room needs an adult). */
export function roomsForParty(adults: number, children: number): number {
  const a = Math.max(1, Math.floor(adults) || 1);
  const c = Math.max(0, Math.floor(children) || 0);
  return Math.min(MAX_ROOMS, a, Math.max(1, Math.ceil((a + c) / 4)));
}

/** A rooms value kept between 1 and min(10, adults); a missing or broken value gives the party default. */
export function clampRooms(value: unknown, adults: number, children = 0): number {
  const n = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return roomsForParty(adults, children);
  return Math.min(MAX_ROOMS, Math.max(1, Math.floor(adults) || 1), Math.max(1, Math.round(n)));
}

const guestsText = (g: RoomGuests): string => `${g.adults} yetişkin${g.children > 0 ? `, ${g.children} çocuk` : ''}`;

/** Who sleeps where, from two rooms on: "Her odada 2 yetişkin" or "1. oda: 3 yetişkin, 2. oda: 2 yetişkin, 1 çocuk"; null for fewer rooms or no data. */
export function roomSplitText(roomGuests: RoomGuests[] | null | undefined): string | null {
  if (!Array.isArray(roomGuests) || roomGuests.length < 2) return null;
  const first = guestsText(roomGuests[0]);
  if (roomGuests.every(g => guestsText(g) === first)) return `Her odada ${first}`;
  return roomGuests.map((g, i) => `${i + 1}. oda: ${guestsText(g)}`).join(', ');
}

/** Heading of a nightly price in a list: "2 oda, gecelik" from two rooms on, else "gecelik". */
export const nightlyForText = (rooms: number): string => (rooms >= 2 ? `${rooms} oda, gecelik` : 'gecelik');

/** "Bu otelde bu kişi sayısı için en az 3 oda gerekir." (13.3) */
export const roomsNeededText = (n: number): string => `Bu otelde bu kişi sayısı için en az ${n} oda gerekir.`;
/** Button of that text: "3 odayla göster". */
export const roomsNeededButton = (n: number): string => `${n} odayla göster`;
/** Planner empty text with more rooms possible (13.5) and its button. */
export const planRoomsEmptyText = (rooms: number): string => `Bu dönemde bu kişi sayısı için ${rooms} odada yer bulunamadı.`;
export const planRoomsEmptyButton = (rooms: number): string => `${rooms} odayla ara`;
/** Hotel list without results (/hotels): same text with "Bu tarihlerde". */
export const listRoomsEmptyText = (rooms: number): string => `Bu tarihlerde bu kişi sayısı için ${rooms} odada yer bulunamadı.`;
/**
 * Rooms of the "more rooms" button (13.5): one more, only while more than two people share a room and the rooms are
 * below min(10, adults). A couple in one room gets null. `children` counts every non-adult (children and infants).
 */
export const moreRoomsOf = (rooms: number, adults: number, children = 0): number | null =>
  (adults + children > rooms * 2 && rooms < Math.min(MAX_ROOMS, adults) ? rooms + 1 : null);

export const ROOMS_EXCEED_ADULTS_TEXT = 'Her odada en az bir yetişkin olmalı.';
/** Subtitle part from two rooms on: " · 2 oda", else "". */
export const roomsSubtitle = (rooms: number): string => (rooms >= 2 ? ` · ${rooms} oda` : '');

/**
 * PERSONA-FIXES 13: several rooms in one booking. Pure helpers, import-free so node tests can load them.
 * Same names and behaviour as the web twin (frontend/src/lib/rooms.ts), keep both the same.
 */
export interface RoomGuest { adults: number; children: number }

export const MAX_PLAN_ROOMS = 10;
export const ROOMS_EXCEED_ADULTS_TEXT = 'Her odada en az bir yetişkin olmalı.';

/** Same shape as TFn of i18n/i18n, kept local so this file stays import free. Turkish by default. */
export type RoomsT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: RoomsT = (text, values) => text.replace(/\{(\w+)\}/g, (all, name: string) => (values && name in values ? String(values[name]) : all));
export const roomsExceedAdultsText = (t: RoomsT = trT): string => t('Her odada en az bir yetişkin olmalı.');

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

const part = (g: RoomGuest, t: RoomsT) => [
  t('{count} yetişkin', { count: g.adults }),
  ...(g.children > 0 ? [t('{count} çocuk', { count: g.children })] : []),
].join(', ');

/** 13.6: "Her odada 2 yetişkin" when all rooms are equal, else "1. oda: 3 yetişkin, 2. oda: 2 yetişkin"; null below two rooms. */
export function roomSplitText(roomGuests: RoomGuest[] | null | undefined, t: RoomsT = trT): string | null {
  if (!roomGuests || roomGuests.length < 2) return null;
  const first = roomGuests[0];
  if (roomGuests.every((g) => g.adults === first.adults && g.children === first.children)) return t('Her odada {guests}', { guests: part(first, t) });
  return roomGuests.map((g, i) => t('{count}. oda: {guests}', { count: i + 1, guests: part(g, t) })).join(', ');
}

/** 13.5 result subtitle part: " · 2 oda" from two rooms on, else empty. */
export const roomsSubtitle = (rooms: number, t: RoomsT = trT): string => (rooms >= 2 ? t(' · {count} oda', { count: rooms }) : '');

/** 13.6: prices per night of a list are for the whole group and say so from two rooms on. */
export const nightlyLabel = (rooms: number, t: RoomsT = trT): string => (rooms >= 2 ? t('{count} oda, gecelik', { count: rooms }) : t('Gecelik'));

/** 13.3: the hotel needs more rooms for this group. */
export const roomsNeededText = (n: number, t: RoomsT = trT): string => t('Bu otelde bu kişi sayısı için en az {count} oda gerekir.', { count: n });
export const showWithRoomsText = (n: number, t: RoomsT = trT): string => t('{count} odayla göster', { count: n });

/** 13.5: nothing found for the whole group in `rooms` rooms. */
export const plannerNoRoomsText = (rooms: number, t: RoomsT = trT): string => t('Bu dönemde bu kişi sayısı için {count} odada yer bulunamadı.', { count: rooms });
export const searchWithRoomsText = (n: number, t: RoomsT = trT): string => t('{count} odayla ara', { count: n });
/** Tab "Otel" and `/hotels`: nothing found for the whole group in `rooms` rooms. */
export const hotelsNoRoomsText = (rooms: number, t: RoomsT = trT): string => t('Bu tarihlerde bu kişi sayısı için {count} odada yer bulunamadı.', { count: rooms });
/**
 * The next room count that can help (13.5): only while more than two people share a room (adults + children > rooms x 2)
 * and rooms < min(10, adults); null otherwise (a couple in one room keeps today's text, no button).
 */
export const nextRooms = (rooms: number, adults: number, children: number): number | null =>
  (adults + children > rooms * 2 && rooms < Math.min(MAX_PLAN_ROOMS, adults) ? rooms + 1 : null);

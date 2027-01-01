/**
 * D137 "Oda ekle": the first room on one screen. Pure helpers (form check, request body) and the one call.
 * The server makes the codes from the name; "Gelişmiş" may set them.
 */
import { api } from './api';

export interface QuickRoomForm {
  name: string; rooms: string; persons: string; nightPrice: string; breakfast: boolean;
  /** '' = not refundable, else days before arrival (0-365). */
  freeDays: string;
  roomCode: string; planCode: string;
}

export type QuickRoomField = 'name' | 'rooms' | 'persons' | 'nightPrice' | 'freeDays' | 'roomCode' | 'planCode';

export const QUICK_ROOM_EMPTY: QuickRoomForm = {
  name: '', rooms: '1', persons: '2', nightPrice: '', breakfast: true, freeDays: '3', roomCode: '', planCode: '',
};

export const QUICK_ROOM_NIGHTS = 365;

const CODE = /^[A-Z0-9_]{2,30}$/;

/** "1.500" or "1500,50" becomes 1500 / 1500.5; null when not a price. */
export function parsePrice(raw: string): number | null {
  const t = raw.trim().replace(/\s/g, '');
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(t)) return null;
  const normal = /\.\d{3}(,|$)/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(',', '.');
  const n = Number(normal);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function quickRoomErrors(f: QuickRoomForm): Partial<Record<QuickRoomField, string>> {
  const e: Partial<Record<QuickRoomField, string>> = {};
  if (!f.name.trim()) e.name = 'Odaya bir ad verin, örneğin "Deniz manzaralı oda".';
  else if (f.name.trim().length > 120) e.name = 'En fazla 120 karakter.';
  if (!/^\d+$/.test(f.rooms) || Number(f.rooms) < 1 || Number(f.rooms) > 10000) e.rooms = 'Bu odadan kaç tane var? 1 veya daha fazla yazın.';
  if (!/^\d+$/.test(f.persons) || Number(f.persons) < 1 || Number(f.persons) > 20) e.persons = '1 ile 20 arasında kişi sayısı yazın.';
  const p = parsePrice(f.nightPrice);
  if (p === null || p > 9_999_999_999) e.nightPrice = 'Bir gecenin fiyatını rakamla yazın, örneğin 1500.';
  if (f.freeDays !== '' && (!/^\d+$/.test(f.freeDays) || Number(f.freeDays) > 365)) e.freeDays = '0 ile 365 gün arasında yazın.';
  if (f.roomCode && !CODE.test(f.roomCode)) e.roomCode = 'Büyük harf, rakam ve _ (2-30 karakter).';
  if (f.planCode && !CODE.test(f.planCode)) e.planCode = 'Büyük harf, rakam ve _ (2-30 karakter).';
  return e;
}

export function quickRoomBody(f: QuickRoomForm) {
  return {
    name: f.name.trim(), rooms: Number(f.rooms), persons: Number(f.persons), nightPrice: parsePrice(f.nightPrice),
    breakfastIncluded: f.breakfast, freeCancellationDaysBefore: f.freeDays === '' ? null : Number(f.freeDays),
    ...(f.roomCode ? { roomCode: f.roomCode } : {}), ...(f.planCode ? { planCode: f.planCode } : {}),
  };
}

/** The sentence under the button, what will be written. */
export function quickRoomSummary(f: QuickRoomForm): string | null {
  const p = parsePrice(f.nightPrice);
  if (!f.name.trim() || p === null) return null;
  const cancel = f.freeDays === '' ? 'iade yok' : f.freeDays === '0' ? 'girişe kadar ücretsiz iptal' : `girişten ${f.freeDays} gün öncesine kadar ücretsiz iptal`;
  return `${f.name.trim()}: ${f.rooms} oda, ${f.persons} kişi, gecesi ${p.toLocaleString('tr-TR')}, ${f.breakfast ? 'kahvaltı dahil' : 'yemek yok'}, ${cancel}. Bugünden başlayarak ${QUICK_ROOM_NIGHTS} gün satışa açılır.`;
}

export interface QuickRoomCreated {
  roomTypeId: string; roomCode: string; ratePlanId: string; planCode: string; currency: string; from: string; to: string; nights: number;
}

export const quickRoomApi = {
  create: (hotelId: string, body: ReturnType<typeof quickRoomBody>) =>
    api.post<QuickRoomCreated>(`/api/hotels/${encodeURIComponent(hotelId)}/quick-room`, body),
};

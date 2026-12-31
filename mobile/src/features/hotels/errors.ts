/**
 * Texts for hotel availability and quote errors (PERSONA-FIXES 9.2): the server's English message is never
 * shown. Import-free so node tests can load it; `err` is anything with an optional `code` and `message` (ApiError).
 * Same as frontend/src/lib/hotel-errors.ts, keep both the same. Turkish unless `t` is given.
 */
import { roomsNeededText, type RoomsT } from './roomsParty';

const trT: RoomsT = (text, values) => text.replace(/\{(\w+)\}/g, (all, name: string) => (values && name in values ? String(values[name]) : all));

export const HOTEL_GROUP_LIMIT_TEXT = 'En fazla 10 oda ve 20 yetişkin seçebilirsiniz.';
export const HOTEL_CHILDREN_LIMIT_TEXT = 'En fazla 10 çocuk seçebilirsiniz, yaşlar 0 ile 17 arasında olmalıdır.';

export function hotelErrorText(err: unknown, fallback?: string, t: RoomsT = trT): string {
  const e = (err && typeof err === 'object' ? err : {}) as { code?: string | null; message?: string };
  const msg = (e.message ?? '').toLowerCase();
  switch (e.code) {
    case 'STAY_RANGE_INVALID':
      if (msg.includes('past')) return t('Giriş tarihi bugünden önce olamaz.');
      if (msg.includes('exceed')) return t('En fazla 30 gece seçilebilir.');
      return t('Çıkış tarihi giriş tarihinden sonra olmalıdır.');
    case 'HOTEL_NOT_BOOKABLE': return t('Bu otel şu anda rezervasyona açık değil.');
    case 'ROOM_TYPE_NOT_BOOKABLE':
    case 'RATE_PLAN_NOT_BOOKABLE': return t('Bu oda şu anda satışa kapalı. Başka bir oda seçin.');
    case 'ROOM_CAPACITY_EXCEEDED':
    case 'OCCUPANCY_EXCEEDED': return t('Bu oda seçtiğiniz kişi sayısına uygun değil. Oda sayısını artırın ya da başka bir oda seçin.');
    case 'ROOMS_EXCEED_ADULTS': return t('Her odada en az bir yetişkin olmalı.');
    case 'INVENTORY_UNAVAILABLE': return t('Bu tarihlerde bu odadan yeterli sayıda boş oda kalmadı.');
  }
  if (msg.includes('rooms must be') || msg.includes('adults must be')) return t('En fazla 10 oda ve 20 yetişkin seçebilirsiniz.');
  if (msg.includes('children')) return t('En fazla 10 çocuk seçebilirsiniz, yaşlar 0 ile 17 arasında olmalıdır.');
  if (msg.includes('checkin and checkout are required')) return t('Giriş ve çıkış tarihini seçin.');
  return fallback ?? t('Müsaitlik şu anda alınamadı. Lütfen tekrar deneyin.');
}

/** "Bu grup için uygun oda tipi yok. En büyük oda 4 kişilik, bu tarihlerde 3 oda boş." (PERSONA-FIXES 9.2). */
export function groupReasonText(r: { largestRoomGuests?: number | null; freeRooms?: number | null; roomsNeeded?: number | null }, t: RoomsT = trT): string {
  if (r.roomsNeeded && r.roomsNeeded > 1) return roomsNeededText(r.roomsNeeded, t);
  const largest = r.largestRoomGuests || null;
  const free = typeof r.freeRooms === 'number' ? r.freeRooms : null;
  if (largest && free != null) {
    return t('Bu grup için uygun oda tipi yok. En büyük oda {count} kişilik, bu tarihlerde {rooms} oda boş.', { count: largest, rooms: free });
  }
  if (largest) return t('Bu grup için uygun oda tipi yok. En büyük oda {count} kişilik.', { count: largest });
  if (free != null) return t('Bu grup için uygun oda tipi yok. Bu tarihlerde {count} oda boş.', { count: free });
  return t('Bu grup için uygun oda tipi yok.');
}

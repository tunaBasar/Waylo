/**
 * Turkish texts for hotel availability and quote errors (PERSONA-FIXES 9.2): the server's English message is never
 * shown. Import-free so node tests can load it; `err` is anything with an optional `code` and `message` (ApiError).
 * Same as frontend/src/lib/hotel-errors.ts, keep both the same.
 */

import { ROOMS_EXCEED_ADULTS_TEXT, roomsNeededText } from './roomsParty';

export const HOTEL_GROUP_LIMIT_TEXT = 'En fazla 10 oda ve 20 yetişkin seçebilirsiniz.';
export const HOTEL_CHILDREN_LIMIT_TEXT = 'En fazla 10 çocuk seçebilirsiniz, yaşlar 0 ile 17 arasında olmalıdır.';

export function hotelErrorText(err: unknown, fallback = 'Müsaitlik şu anda alınamadı. Lütfen tekrar deneyin.'): string {
  const e = (err && typeof err === 'object' ? err : {}) as { code?: string | null; message?: string };
  const msg = (e.message ?? '').toLowerCase();
  switch (e.code) {
    case 'STAY_RANGE_INVALID':
      if (msg.includes('past')) return 'Giriş tarihi bugünden önce olamaz.';
      if (msg.includes('exceed')) return 'En fazla 30 gece seçilebilir.';
      return 'Çıkış tarihi giriş tarihinden sonra olmalıdır.';
    case 'HOTEL_NOT_BOOKABLE': return 'Bu otel şu anda rezervasyona açık değil.';
    case 'ROOM_TYPE_NOT_BOOKABLE':
    case 'RATE_PLAN_NOT_BOOKABLE': return 'Bu oda şu anda satışa kapalı. Başka bir oda seçin.';
    case 'ROOM_CAPACITY_EXCEEDED':
    case 'OCCUPANCY_EXCEEDED': return 'Bu oda seçtiğiniz kişi sayısına uygun değil. Oda sayısını artırın ya da başka bir oda seçin.';
    case 'ROOMS_EXCEED_ADULTS': return ROOMS_EXCEED_ADULTS_TEXT;
    case 'INVENTORY_UNAVAILABLE': return 'Bu tarihlerde bu odadan yeterli sayıda boş oda kalmadı.';
  }
  if (msg.includes('rooms must be') || msg.includes('adults must be')) return HOTEL_GROUP_LIMIT_TEXT;
  if (msg.includes('children')) return HOTEL_CHILDREN_LIMIT_TEXT;
  if (msg.includes('checkin and checkout are required')) return 'Giriş ve çıkış tarihini seçin.';
  return fallback;
}

/** "Bu grup için uygun oda tipi yok. En büyük oda 4 kişilik, bu tarihlerde 3 oda boş." (PERSONA-FIXES 9.2). */
export function groupReasonText(r: { largestRoomGuests?: number | null; freeRooms?: number | null; roomsNeeded?: number | null }): string {
  if (r.roomsNeeded && r.roomsNeeded > 1) return roomsNeededText(r.roomsNeeded);
  const why = [
    r.largestRoomGuests ? `En büyük oda ${r.largestRoomGuests} kişilik` : null,
    typeof r.freeRooms === 'number' ? `bu tarihlerde ${r.freeRooms} oda boş` : null,
  ].filter(Boolean).join(', ');
  return why ? `Bu grup için uygun oda tipi yok. ${why}.` : 'Bu grup için uygun oda tipi yok.';
}

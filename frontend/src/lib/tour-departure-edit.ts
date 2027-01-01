/**
 * Changing one departure of a tour (feedback s4, item 24), the rules of TourService.updateDeparture/applyDeparture:
 * price, child price, minimum and capacity may change any time (capacity never below the places held or sold), date and
 * time only while nobody holds or bought a place. Prices of existing bookings never change. The server sends no mail on a
 * change, so a time change with participants is not offered at all (it is blocked there as well).
 */
export interface DepartureEditForm { date: string; time: string; capacity: string; minPeople: string; priceAdult: string; priceChild: string }

const num = (s: string): number | null => (s.trim() === '' ? null : Number(s.replace(',', '.')));

/** Places held or sold: capacity minus free. */
export const takenPlaces = (d: { capacity: number; free: number }) => Math.max(0, d.capacity - d.free);

export function departureEditErrors(f: DepartureEditForm, taken: number): Partial<Record<keyof DepartureEditForm, string>> {
  const e: Partial<Record<keyof DepartureEditForm, string>> = {};
  const cap = Number(f.capacity);
  if (!Number.isInteger(cap) || cap < 1 || cap > 1000) e.capacity = 'Kapasite 1 ile 1000 arasında olmalıdır.';
  else if (cap < taken) e.capacity = `Kapasite satılan ve ayrılmış ${taken} yerin altına inemez.`;
  const min = num(f.minPeople);
  if (min !== null && (!Number.isInteger(min) || min < 1 || (Number.isInteger(cap) && min > cap))) e.minPeople = 'En az katılımcı 1 ile kapasite arasında olmalıdır.';
  const pa = num(f.priceAdult);
  if (pa !== null && !(pa > 0)) e.priceAdult = 'Fiyat 0\'dan büyük olmalıdır.';
  const pc = num(f.priceChild);
  if (pc !== null && !(pc >= 0)) e.priceChild = 'Çocuk fiyatı negatif olamaz.';
  return e;
}

/** The PUT body: every field, because the server writes an empty price as "tour price" (null). */
export function departureEditBody(f: DepartureEditForm, taken: number) {
  return {
    ...(taken === 0 ? { date: f.date, time: f.time } : {}),
    capacity: Number(f.capacity), minPeople: num(f.minPeople), priceAdult: num(f.priceAdult), priceChild: num(f.priceChild),
  };
}

export const DEPARTURE_EDIT_NOTE =
  'Yeni fiyat yalnız bundan sonraki satışlara uygulanır, mevcut rezervasyonlar ödedikleri fiyatla kalır. Boş fiyat tur fiyatı demektir.';
export const DEPARTURE_DATE_LOCKED =
  'Bu kalkışta satılmış veya ayrılmış yer olduğu için tarih ve saat değiştirilemez. Değişmesi gerekiyorsa kalkışı iptal edin, herkese tam iade yapılır.';

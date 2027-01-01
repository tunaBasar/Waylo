/**
 * D130 (01.01.2027): hotel price alerts in the same crm mechanism as flights and buses. A city or one hotel, exact dates,
 * the party and rooms, an optional wished total; "haber ver" when the cheapest total for the stay falls. Pure helpers.
 * Twin of mobile/src/features/priceAlerts/hotelAlert.ts, keep both identical below this comment.
 */
type T = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: T = (s, v) => s.replace(/\{(\w+)\}/g, (a, k: string) => (v && k in v ? String(v[k]) : a));

export interface HotelStayForAlert {
  city: string; hotelId?: string | null; hotelName?: string | null;
  checkIn: string; checkOut: string; adults: number; rooms: number; childrenAges: number[];
}
export interface HotelAlertRequest {
  vertical: 'HOTEL'; origin: string; destination: string; travelDate: string; adults: number;
  hotelId?: string; hotelName?: string; checkOut: string; rooms: number; childrenAges: number[]; wishedPrice?: number;
}
export interface HotelAlertFacts {
  origin: string; destination: string; travelDate: string; adults: number;
  hotelId?: string | null; checkOut?: string | null; rooms?: number | null; childrenAges?: number[] | null; wishedPrice?: number | null;
}

/** The request of the stay on the screen; a wished total is optional and must be above zero. */
export function hotelAlertRequest(s: HotelStayForAlert, wished?: number | null): HotelAlertRequest {
  return {
    vertical: 'HOTEL', origin: s.city.trim(), destination: s.hotelId ? (s.hotelName ?? '').trim() : '*', travelDate: s.checkIn,
    adults: s.adults, ...(s.hotelId ? { hotelId: s.hotelId, hotelName: (s.hotelName ?? '').trim() } : {}),
    checkOut: s.checkOut, rooms: s.rooms, childrenAges: [...s.childrenAges], ...(wished && wished > 0 ? { wishedPrice: wished } : {}),
  };
}

/** "Kaleiçi Pansiyon (Antalya)" or "Antalya, tüm oteller". */
export function hotelAlertTitle(a: HotelAlertFacts, t: T = fill): string {
  return a.hotelId && a.destination && a.destination !== '*' ? `${a.destination} (${a.origin})` : t('{city}, tüm oteller', { city: a.origin });
}

/** "2 yetişkin, 1 çocuk, 1 oda" */
export function hotelAlertParty(a: HotelAlertFacts, t: T = fill): string {
  const kids = a.childrenAges?.length ?? 0;
  return [t('{count} yetişkin', { count: a.adults }), ...(kids ? [t('{count} çocuk', { count: kids })] : []), t('{count} oda', { count: a.rooms ?? 1 })].join(', ');
}

/** The search of the alert in the keys the hotel pages read (city list or one hotel, dates, party, rooms). */
export function hotelAlertQuery(a: HotelAlertFacts): string {
  const q = new URLSearchParams({ checkIn: a.travelDate, checkOut: a.checkOut ?? a.travelDate, rooms: String(a.rooms ?? 1), adults: String(a.adults) });
  for (const age of a.childrenAges ?? []) q.append('childrenAges', String(age));
  if (!a.hotelId) q.set('city', a.origin);
  return q.toString();
}

/** Text of the optional wished total under the button. */
export const WISHED_PRICE_LABEL = 'İstediğim toplam fiyat (isteğe bağlı)';
export const HOTEL_ALERT_HINT = 'Konaklamanın en düşük toplamı şimdiki fiyatın ya da istediğiniz fiyatın altına inerse haber veririz, günde en çok bir kez.';

/**
 * o3 (Neslihan): where the notice arrives, said once and the same way everywhere (notification-service
 * PriceAlertEventListener: a PUSH row for every alert, shown under the bell and sent to the phone when the app allows
 * notifications; hotel alerts also by e-mail with the stop link).
 */
export function alertChannelText(vertical: string, t: T = fill): string {
  return vertical === 'HOTEL'
    ? t('Haberi Waylo bildirimlerine (zil simgesi), uygulamada bildirimler açıksa telefonunuza ve e-posta adresinize göndeririz.')
    : t('Haberi Waylo bildirimlerine (zil simgesi) ve uygulamada bildirimler açıksa telefonunuza göndeririz.');
}

/** "Çıkış 2 Ocak 2027 · İstediğiniz fiyat ₺1.000" for a hotel alert of the list; null for flights and buses. */
export function hotelAlertExtraText(a: HotelAlertFacts & { vertical?: string }, day: (iso: string) => string, amount: (n: number) => string, t: T = fill): string | null {
  if (a.vertical !== 'HOTEL') return null;
  const parts = [a.checkOut ? t('Çıkış {date}', { date: day(a.checkOut) }) : null,
    a.wishedPrice && a.wishedPrice > 0 ? t('İstediğiniz fiyat {amount}', { amount: amount(a.wishedPrice) }) : t('İstediğiniz fiyat yok, her düşüşte')];
  return parts.filter(Boolean).join(' · ');
}

/** The alert of the list that this request would create (the server answers 200 for it), null when none. */
export function sameAlert<A extends HotelAlertFacts & { vertical: string; status?: string }>(alerts: readonly A[], r: { vertical: string; origin: string; destination: string; travelDate: string; hotelId?: string | null; checkOut?: string | null }): A | null {
  const f = (s: string | null | undefined) => (s ?? '').trim().toLocaleLowerCase('tr');
  return alerts.find(a => a.status !== 'EXPIRED' && a.vertical === r.vertical && f(a.origin) === f(r.origin) && f(a.destination) === f(r.destination)
    && a.travelDate === r.travelDate && (r.vertical !== 'HOTEL' || ((a.hotelId ?? null) === (r.hotelId ?? null) && (a.checkOut ?? null) === (r.checkOut ?? null)))) ?? null;
}

export const ALERT_SET_TEXT = 'Alarm kurulu, düzenle';

/**
 * Rooms the hotel sold itself (contract D123 4.1). Pure helpers, no network (the calls are in own-sales-api.ts).
 * A night's availability = allotment - out of service - held - confirmed - own sold. The server computes it,
 * these helpers only word it and check the quick form before sending.
 */

export interface OwnSale {
  id: string;
  hotelId: string;
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  guestName: string | null;
  note: string | null;
  createdBy: string;
  createdAt: string;
  cancelledAt: string | null;
  /** D133, optional; guest name, phone and note are cleared 30 days after check-out. */
  guestPhone?: string | null;
  persons?: number | null;
  source?: OwnSaleSource | null;
}

export type OwnSaleSource = 'PHONE' | 'WHATSAPP' | 'WALK_IN' | 'OTHER_SITE';
export const OWN_SALE_SOURCE_LABEL: Record<OwnSaleSource, string> = {
  PHONE: 'Telefon', WHATSAPP: 'WhatsApp', WALK_IN: 'Kapıdan', OTHER_SITE: 'Diğer site',
};
export const OWN_SALE_PRIVACY_NOTE = 'Misafir adı, telefonu ve not yalnız otelinize görünür, çıkıştan 30 gün sonra silinir.';

export interface OwnSaleForm {
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
  rooms: string;
  guestName: string;
  note: string;
  guestPhone?: string;
  persons?: string;
  source?: OwnSaleSource | '';
}

export const OWN_SALE_MAX_NIGHTS = 60;

export type OwnSaleField = 'roomTypeId' | 'checkIn' | 'checkOut' | 'rooms' | 'guestName' | 'note' | 'guestPhone' | 'persons' | 'source';

function utc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function ownSaleNights(checkIn: string, checkOut: string): number {
  return Math.round((utc(checkOut) - utc(checkIn)) / 86_400_000);
}

/** Field errors of the quick form "Kendi satışımı ekle", empty object when it can be sent. */
export function ownSaleFormErrors(f: OwnSaleForm, today: string): Partial<Record<OwnSaleField, string>> {
  const e: Partial<Record<OwnSaleField, string>> = {};
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!f.roomTypeId) e.roomTypeId = 'Oda tipi seçin.';
  if (!iso.test(f.checkIn)) e.checkIn = 'Giriş tarihini seçin.';
  else if (utc(f.checkIn) < utc(today) - 86_400_000) e.checkIn = 'Giriş tarihi geçmişte olamaz.';
  if (!iso.test(f.checkOut)) e.checkOut = 'Çıkış tarihini seçin.';
  else if (iso.test(f.checkIn)) {
    const n = ownSaleNights(f.checkIn, f.checkOut);
    if (n < 1) e.checkOut = 'Çıkış, girişten sonra olmalı.';
    else if (n > OWN_SALE_MAX_NIGHTS) e.checkOut = `En fazla ${OWN_SALE_MAX_NIGHTS} gece girilebilir.`;
  }
  const rooms = Number(f.rooms);
  if (!/^\d+$/.test(f.rooms) || rooms < 1 || rooms > 100) e.rooms = '1 ile 100 arasında oda sayısı girin.';
  if (f.guestName.length > 120) e.guestName = 'En fazla 120 karakter.';
  if (f.note.length > 500) e.note = 'En fazla 500 karakter.';
  if (f.guestPhone && !/^[+0-9 ()-]{7,30}$/.test(f.guestPhone.trim())) e.guestPhone = 'Telefonu rakamlarla yazın, örneğin 0532 111 22 33.';
  if (f.persons && (!/^\d+$/.test(f.persons) || Number(f.persons) < 1 || Number(f.persons) > 60)) e.persons = '1 ile 60 arasında kişi sayısı girin.';
  return e;
}

/** Day cell text, null when the hotel sold nothing on that night. */
export function ownSoldText(ownSold: number | undefined): string | null {
  return ownSold && ownSold > 0 ? `Sizin satışınız: ${ownSold}` : null;
}

/** Lowest allotment a partner may type for a night: everything already promised (Waylo and the hotel itself). */
export function committedRooms(row: { held: number; confirmed: number; ownSold?: number }): number {
  return row.held + row.confirmed + (row.ownSold ?? 0);
}

/** "Not enough free rooms on 2027-01-05 (free: 0)" from the server becomes a Turkish sentence naming the day. */
export function ownSaleErrorText(code: string | undefined, message: string | undefined): string | null {
  if (code === 'OWN_SALE_NO_ROOM') {
    const m = /on (\d{4})-(\d{2})-(\d{2}) \(free: (\d+)\)/.exec(message ?? '');
    if (m) return `${m[3]}.${m[2]}.${m[1]} gecesinde yeterli boş oda yok (boş: ${m[4]}). Satış kaydedilmedi.`;
    return 'Seçilen gecelerden birinde yeterli boş oda yok. Satış kaydedilmedi.';
  }
  if (code === 'OWN_SALE_ALREADY_CANCELLED') return 'Bu satış zaten geri alınmış.';
  if (code === 'INVENTORY_BELOW_COMMITTED') {
    const d = /on (\d{4})-(\d{2})-(\d{2})/.exec(message ?? '');
    return d
      ? `${d[3]}.${d[2]}.${d[1]} için satışa açık oda sayısı, satılmış ve tutulan odaların altına inemez.`
      : 'Satışa açık oda sayısı, satılmış ve tutulan odaların altına inemez.';
  }
  return null;
}

/** "12.01.2027 - 14.01.2027, 2 gece, 1 oda" */
export function ownSaleSummary(s: Pick<OwnSale, 'checkIn' | 'checkOut' | 'rooms'>): string {
  const tr = (iso: string) => iso.split('-').reverse().join('.');
  return `${tr(s.checkIn)} - ${tr(s.checkOut)}, ${ownSaleNights(s.checkIn, s.checkOut)} gece, ${s.rooms} oda`;
}

/** The button that opens the quick form, the same words in the calendar, the card and the orders page. */
export const OWN_SALE_BUTTON = 'Telefonla gelen rezervasyonu ekle';
/** Anchor of the own sales card in the calendar: /partner/calendar#telefon-rezervasyonu opens the form. */
export const OWN_SALE_ANCHOR = 'telefon-rezervasyonu';
export const OWN_SALE_LOWERED_HINT =
  'Telefonla veya resepsiyonda sattığınız bir oda mı? Satışa açık oda sayısını düşürmek yerine değişikliği geri alın ve "Telefonla gelen rezervasyonu ekle" ile misafir adıyla kaydedin, gelen misafirlerin listesinde görünür.';

/** True when an edit sets a night's room count below what is saved (a hand-made sale, usually). */
export function allotmentLowered(edited: Record<string, string>, saved: (date: string) => number | undefined): boolean {
  return Object.entries(edited).some(([date, v]) => {
    const before = saved(date);
    return v !== '' && before !== undefined && Number(v) < before;
  });
}

/** Own sales that are not taken back and do not end before the given day, by arrival. */
export function upcomingOwnSales<T extends Pick<OwnSale, 'checkIn' | 'checkOut' | 'cancelledAt'>>(list: T[], today: string): T[] {
  return list.filter(s => !s.cancelledAt && s.checkOut > today).sort((a, b) => a.checkIn.localeCompare(b.checkIn));
}

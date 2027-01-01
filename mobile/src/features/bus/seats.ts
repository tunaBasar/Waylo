import { ApiError, type BusSaleInfo, type Gender, type SeatLayout, type SeatState } from '@/api';
import { duplicateIdentityIndex, identityError, identityPayload, type IdentityInput } from '@/features/bus/identity';
import { departureDay, guardianErrors, guardianPayload } from '@/features/bus/guardian';

export const GENDER_LABEL: Record<Gender, string> = { FEMALE: 'Kadın', MALE: 'Erkek' };
export const MAX_SEATS = 5;

/** Seats per row for a layout. */
export function seatsPerRow(layout: SeatLayout): number {
  return layout === 'TWO_PLUS_TWO' ? 4 : 3;
}

/** Splits seats into rows. Each row is [left block, right block]; a 2+1 right block has one seat. */
export function seatRows(layout: SeatLayout, seats: SeatState[]): SeatState[][][] {
  const per = seatsPerRow(layout);
  const rows: SeatState[][][] = [];
  for (let i = 0; i < seats.length; i += per) {
    const row = seats.slice(i, i + per);
    rows.push([row.slice(0, 2), row.slice(2)]);
  }
  return rows;
}

/**
 * i3 (01.01.2027): where a seat is, for the screen reader and the plan: its row (row 1 is at the driver, the last row at the
 * back), window or aisle. "ön sıra, cam kenarı", "3. sıra, koridor", "arka sıra, cam kenarı".
 */
export function seatPlace(layout: SeatLayout, seatNo: number, seatCount: number): { row: number; rows: number; window: boolean } {
  const per = seatsPerRow(layout);
  const idx = (seatNo - 1) % per;
  return { row: Math.floor((seatNo - 1) / per) + 1, rows: Math.max(1, Math.ceil(seatCount / per)), window: idx === 0 || idx === per - 1 };
}

export function seatPlaceText(layout: SeatLayout, seatNo: number, seatCount: number,
  t: (text: string, values?: Readonly<Record<string, string | number>>) => string = (s, v) => s.replace(/\{(\w+)\}/g, (a, k: string) => (v && k in v ? String(v[k]) : a))): string {
  const p = seatPlace(layout, seatNo, seatCount);
  const row = p.row === 1 ? t('ön sıra') : p.row === p.rows ? t('arka sıra') : t('{row}. sıra', { row: p.row });
  return `${row}, ${p.window ? t('cam kenarı') : t('koridor')}`;
}

/** The seat sharing a 2-seat block, or null (single seat of a 2+1 row). */
export function neighborSeat(layout: SeatLayout, seatNo: number): number | null {
  const per = seatsPerRow(layout);
  const idx = (seatNo - 1) % per;
  if (layout === 'TWO_PLUS_ONE' && idx === 2) return null;
  return idx % 2 === 0 ? seatNo + 1 : seatNo - 1;
}

/**
 * Early feedback only (the server decides): neighbour taken by the other gender and not picked in this booking.
 * allowMixed: the company allows mixed neighbours (BUS-COMPLIANCE section 4).
 */
export function seatBlockedByGender(layout: SeatLayout, seats: SeatState[], seatNo: number, gender: Gender, picked: number[], allowMixed = false): boolean {
  if (allowMixed) return false;
  const n = neighborSeat(layout, seatNo);
  if (n === null || picked.includes(n)) return false;
  const other = seats.find((s) => s.seatNo === n);
  return !!other && !other.available && other.occupantGender !== null && other.occupantGender !== gender;
}

/** Seat-map hint (section 4): the gender rule belongs to the company. Same texts as the web. */
export function seatRuleText(allowMixedGenderNeighbours: boolean | undefined): string {
  return allowMixedGenderNeighbours
    ? 'Firma kuralı: bu firma yan yana farklı cinsiyetten yolcu satışına izin veriyor.'
    : 'Firma kuralı: yan yana farklı cinsiyetten, aynı biletlemede olmayan yolcular oturamaz.';
}
export const SEAT_GENDER_CONFLICT_TEXT = 'Firma kuralı: yan koltukta farklı cinsiyetten yolcu var. Başka koltuk seçin.';

/** Section 3.2: the passenger notice box text is BUS_PASSENGER_NOTICE_TEXT (features/legal/legalTexts). */
export const KVKK_CONSENT_ERROR = 'Devam etmek için yolcu bilgileri aydınlatma metnini onaylayın.';

/** Section 6.1: the missing withdrawal right; the cancellation rule comes from busPolicyText (features/format). */
export const NO_WITHDRAWAL_NOTE = 'Yolcu taşımacılığında 14 günlük cayma hakkı yoktur.';

/** o3 (01.01.2027): the carrier sentence of the purchase page, the order and the e-ticket. */
export const BUS_CARRIER_SENTENCE = 'Taşıyıcı: {name}. Bileti Waylo aracılığıyla satın alıyorsunuz.';

/**
 * Section 6.1 lines: carrier with authorization, seller (agent) with MERSİS. Lines with unknown data are left out.
 * tr: the screen's t() (DECISIONS-3112 9); without it the Turkish whole sentences are filled in. Same as the web.
 */
export function saleInfoLines(i: BusSaleInfo | null | undefined,
  tr: (text: string, values?: Record<string, string | number>) => string = fillIn): string[] {
  if (!i) return [];
  const out: string[] = [];
  if (i.carrierName) {
    const name = i.carrierName;
    // o3: one form on the purchase page and the order: the carrier runs the trip, Waylo sells as agent
    out.push(tr(BUS_CARRIER_SENTENCE, { name }));
    if (i.carrierAuthorizationNumber) out.push(tr('Taşıyıcının yetki belgesi: {number}', {
      number: `${i.carrierAuthorizationType ? `${i.carrierAuthorizationType} ` : ''}${i.carrierAuthorizationNumber}` }));
  }
  if (i.agentTradeName) {
    const name = i.agentTradeName;
    const mersis = i.agentMersisNumber ?? '';
    const auth = i.agentAuthorizationNumber ?? '';
    if (mersis && auth) out.push(tr('Aracı acente: {name}, MERSİS {mersis}, acente yetki belgesi {number}', { name, mersis, number: auth }));
    else if (mersis) out.push(tr('Aracı acente: {name}, MERSİS {mersis}', { name, mersis }));
    else if (auth) out.push(tr('Aracı acente: {name}, acente yetki belgesi {number}', { name, number: auth }));
    else out.push(tr('Aracı acente: {name}', { name }));
  }
  return out;
}

export function fillIn(text: string, values?: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (all, k: string) => (values && k in values ? String(values[k]) : all));
}

const ERROR_TEXT: Record<string, string> = {
  BUS_SALES_DISABLED: 'Otobüs bileti satışı henüz açık değil.',
  SEAT_TAKEN: 'Seçilen koltuk az önce satıldı. Başka koltuk seçin.',
  SEAT_GENDER_CONFLICT: SEAT_GENDER_CONFLICT_TEXT,
  KVKK_CONSENT_REQUIRED: KVKK_CONSENT_ERROR,
  INVALID_CONTACT: 'İletişim bilgileri geçersiz. Telefon ve e-posta adresini kontrol edin.',
  SALES_CLOSED: 'Bu sefer için bilet satışı kapandı.',
  PARTNER_NOT_SELLABLE: 'Bu firmanın seferi şu an satışa kapalı.',
  INVALID_SEAT: 'Geçersiz koltuk.',
  SEGMENT_NOT_OFFERED: 'Bu güzergah için fiyat yok.',
  INVALID_IDENTITY: 'Yolcu kimlik bilgileri geçersiz. T.C. kimlik no veya pasaport ve uyruk bilgisini kontrol edin.',
  DUPLICATE_IDENTITY: 'Aynı kimlik bilgisi bir biletlemede iki kez kullanılamaz.',
  GUARDIAN_REQUIRED: '18 yaşından küçük yolcu için veli adı ve telefonu gerekli.',
  INVALID_BIRTH_DATE: 'Yolcunun doğum tarihi geçersiz.',
  ADMIN_CANNOT_PURCHASE: 'Platform yöneticisi hesabı ile satın alma yapılamaz.',
};

export function busErrorMessage(err: unknown, fallback: string): string {
  const code = err instanceof ApiError ? err.code : null;
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code];
  return (err instanceof Error && err.message) || fallback;
}

/**
 * Identity fields are personal data: kept in memory (and the login-detour draft) only. First and last name per seat,
 * gender from the seat choice (locked), optional "Engelli yolcu" flag (BUS-COMPLIANCE section 3).
 */
export interface Picked extends IdentityInput {
  seatNo: number; firstName: string; lastName: string; gender: Gender; disabled: boolean;
  /** DECISIONS-3112 3.1 (features/bus/guardian) */
  birthDate: string; guardianSeatNo: number | null; guardianName: string; guardianPhone: string;
}

export const newPassenger = (seatNo: number, gender: Gender): Picked =>
  ({ seatNo, firstName: '', lastName: '', gender, disabled: false, identityType: 'TCKN', identityNumber: '', nationality: '',
    birthDate: '', guardianSeatNo: null, guardianName: '', guardianPhone: '' });

export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName.trim()} ${p.lastName.trim()}`.trim();
export const nameComplete = (p: Picked) => p.firstName.trim().length >= 1 && p.lastName.trim().length >= 1 && fullName(p).length >= 2;

export function conflictSeats(layout: SeatLayout, seats: SeatState[], picked: Picked[], allowMixed = false): Set<number> {
  const nos = picked.map((p) => p.seatNo);
  return new Set(picked.filter((p) => seatBlockedByGender(layout, seats, p.seatNo, p.gender, nos, allowMixed)).map((p) => p.seatNo));
}

/** day: the departure day (features/bus/guardian departureDay); birth date and guardian are checked against it. */
export const passengersReady = (picked: Picked[], conflicts: Set<number>, day = '') =>
  picked.length > 0 && picked.every((p) => nameComplete(p) && identityError(p) === null)
  && duplicateIdentityIndex(picked) < 0 && conflicts.size === 0
  && picked.every((p) => Object.keys(guardianErrors(p, picked, day)).length === 0);

/** Booking contact and KVKK consent (section 3), required by the backend for every new bus booking. */
export interface BusContact { phone: string; email: string; kvkkConsent: boolean }

/** Mirrors bus-service PassengerContact: Turkish error per field, empty object when valid. */
export function contactErrors(phone: string, email: string): { phone?: string; email?: string } {
  const out: { phone?: string; email?: string } = {};
  const p = phone.trim();
  const digits = p.replace(/[\s()+-]/g, '');
  if (!/^[0-9+()\s-]{7,30}$/.test(p) || !/^[0-9]{7,15}$/.test(digits)) out.phone = 'Geçerli bir telefon numarası girin.';
  const e = email.trim();
  if (e.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) out.email = 'Geçerli bir e-posta adresi girin.';
  return out;
}

export const contactReady = (c: BusContact) => c.kvkkConsent && Object.keys(contactErrors(c.phone, c.email)).length === 0;

/** Request of the BUS cart item, same wire shape as the web. */
export function busCartRequest(o: { tripId: string; fromSeq: number; toSeq: number; departureAt?: string }, picked: Picked[], contact: BusContact) {
  const day = departureDay(o.departureAt);
  return {
    tripId: o.tripId, fromSeq: o.fromSeq, toSeq: o.toSeq,
    passengers: picked.map((p) => ({ seatNo: p.seatNo, name: fullName(p), gender: p.gender, ...identityPayload(p), ...(p.disabled ? { disabled: true } : {}), ...guardianPayload(p, day) })),
    contactPhone: contact.phone.trim(), contactEmail: contact.email.trim(), kvkkConsent: contact.kvkkConsent,
  };
}

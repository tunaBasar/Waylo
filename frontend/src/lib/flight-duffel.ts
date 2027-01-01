/**
 * Pure helpers of the Duffel flight screens (DUFFEL-ADAPTER-CONTRACT.md sections 2.5, 3.5, 5, 7).
 * No imports on purpose: the unit tests transpile this file alone. The mobile app keeps a copy in
 * mobile/src/features/flights/duffel.ts, keep both in sync.
 * DECISIONS-3112-CONTRACT 9.3: every text function takes `t` last; the inline default fills the Turkish placeholders.
 */

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export interface DuffelSegment {
  /** i6: the hours at each airport, no zone */
  departureLocal?: string | null;
  arrivalLocal?: string | null;
  flightNumber: string;
  carrierName?: string | null;
  carrierIata?: string | null;
  operatingCarrierName?: string | null;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
  /** i2: airports where the plane lands on the way without a change of flight */
  technicalStops?: string[] | null;
}

export interface FareCondition { allowed: boolean | null; penaltyTry: number | null }

export interface OfferBaggage { carryOn: number | null; checked: number | null }

export type PassengerField = 'BIRTH_DATE' | 'GENDER' | 'EMAIL' | 'PHONE' | 'PASSPORT';

export const PARTIAL_TEXT = 'Bazı havayollarına şu an ulaşılamadı.';
export const TEST_AIRLINE_BADGE = 'Test havayolu';
export const TEST_MODE_BADGE = 'Test modu: gerçek bilet kesilmez';

/** Badge of a DUFFEL offer or order item: the test-mode badge replaces the test-airline one, never both. */
export function testBadgeText(o: { testMode?: boolean | null; testAirline?: boolean | null }, t: TFn = trT): string | null {
  if (o.testMode === true) return t(TEST_MODE_BADGE);
  return o.testAirline ? t(TEST_AIRLINE_BADGE) : null;
}
export const AIRLINE_RULES_SHORT = 'Havayolunun ücret kuralları geçerlidir.';
export const AIRLINE_RULES_NOTICE_BEFORE = 'Uçuş rezervasyonunuz havayolunun ücret kurallarına ve ';
export const AIRLINE_RULES_NOTICE_LINK = 'Taşıma Koşulları';
export const AIRLINE_RULES_NOTICE_AFTER = 'na tabidir. Verdiğiniz bilgiler, rezervasyonunuzun işlenebilmesi için havayoluna iletilir.';
export const AIRLINE_RULES_NOTICE_PLAIN = 'Uçuş rezervasyonunuz havayolunun ücret kurallarına ve Taşıma Koşullarına tabidir. Verdiğiniz bilgiler, rezervasyonunuzun işlenebilmesi için havayoluna iletilir.';
export const KVKK_TRANSFER_TEXT = 'Yolcu bilgileriniz biletin düzenlenebilmesi için Duffel Technology Ltd. (Birleşik Krallık) ve ilgili havayoluna aktarılır.';
export const KVKK_LINK_TEXT = 'Yolcu aydınlatma metni';
export const PRIVACY_PATH = '/ucus/yolcu-aydinlatma';
export const CHECKIN_AIRLINE_TEXT = 'Check-in işlemini havayolunun sitesinden yaparsınız.';
export const AIRLINE_CREDIT_TEXT = 'İade, havayolu kredisi olarak verilir; kod e-postayla gönderilir.';
export const CANCEL_NOT_AVAILABLE_TEXT = 'Bu bilet çevrim içi iptal edilemiyor. Destek talebi açabilirsiniz.';
export const REFUND_QUOTE_EXPIRED_TEXT = 'İade teklifinin süresi doldu. Tutar yeniden hesaplandı, lütfen tekrar onaylayın.';
export const AGE_UNSUPPORTED_TEXT = 'Bu uçuşta 18 yaşından küçük yolcuları çocuk olarak ekleyin.';
export const SEAT_UNAVAILABLE_TEXT = 'Seçtiğiniz koltuk artık boş değil. Lütfen başka bir koltuk seçin.';
export const BAG_UNAVAILABLE_TEXT = 'Seçtiğiniz bagaj artık sunulmuyor. Lütfen yeniden seçin.';
export const PASSPORT_VALIDITY_NOTE = 'Bazı ülkeler en az 6 ay geçerlilik ister.';

/** Duffel offers carry the DFL. id prefix and supplier DUFFEL; everything else is the INTERNAL inventory. */
export function isDuffelOffer(o: { offerId?: string | null; supplier?: string | null }): boolean {
  return o.supplier === 'DUFFEL' || (typeof o.offerId === 'string' && o.offerId.startsWith('DFL.'));
}

/** Order item state while the airline has not issued the ticket yet: no cancel button, a short note instead. */
export const TICKETING_PENDING_TEXT = 'Biletiniz kesiliyor. Birkaç dakika içinde e-postayla bildireceğiz.';
export function isTicketingPending(item: { ticketingStatus?: string | null }): boolean {
  return item.ticketingStatus === 'PENDING';
}

/** The airline refused to issue the ticket: its reason (Turkish, from the backend) and the refund note. */
export const TICKETING_FAILED_REFUND_NOTE = 'Ücretiniz iade edildi.';
export function ticketingFailedText(item: { ticketingStatus?: string | null; ticketingMessage?: string | null }, t: TFn = trT): string | null {
  if (item.ticketingStatus !== 'FAILED') return null;
  const m = (item.ticketingMessage ?? '').trim();
  return m ? `${t(m)} ${t(TICKETING_FAILED_REFUND_NOTE)}` : t(TICKETING_FAILED_REFUND_NOTE);
}

/** Key into GET /api/cancellation-policies: DUFFEL flights have their own rule (FLIGHT_DUFFEL), INTERNAL flights keep FLIGHT. */
export function policyKey(vertical: string, o: { offerId?: unknown; supplier?: unknown }): string {
  const duffel = vertical === 'FLIGHT' && isDuffelOffer({ offerId: typeof o.offerId === 'string' ? o.offerId : null, supplier: typeof o.supplier === 'string' ? o.supplier : null });
  return duffel ? 'FLIGHT_DUFFEL' : vertical;
}

const TR_ASCII: Record<string, string> = { 'ç': 'c', 'Ç': 'C', 'ğ': 'g', 'Ğ': 'G', 'ı': 'i', 'İ': 'I', 'ö': 'o', 'Ö': 'O', 'ş': 's', 'Ş': 'S', 'ü': 'u', 'Ü': 'U' };

/** Name as the airline gets it: Latin capitals without Turkish letters (ç c, ğ g, ı i, İ I, ö o, ş s, ü u). */
export function transliterateName(text: string): string {
  const mapped = text.replace(/[çÇğĞıİöÖşŞüÜ]/g, ch => TR_ASCII[ch] ?? ch);
  return mapped
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z '-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "Bilette görünecek ad: CAGLAR OZTURK", empty while no name is typed. */
export function ticketNameText(first: string, last: string, t: TFn = trT): string {
  const name = [transliterateName(first), transliterateName(last)].filter(Boolean).join(' ');
  return name ? t('Bilette görünecek ad: {name}', { name }) : '';
}

/** "1 sa 20 dk", "45 dk", "2 sa". */
export function minutesText(total: number, t: TFn = trT): string {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60), r = m % 60;
  if (h === 0) return t('{minutes} dk', { minutes: r });
  return r === 0 ? t('{hours} sa', { hours: h }) : t('{hours} sa {minutes} dk', { hours: h, minutes: r });
}

const minutesBetween = (a: string, b: string): number => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000);

/** Waiting minutes at the stop between segment i and i + 1. */
export function layoverMinutes(segments: DuffelSegment[], i: number): number {
  return Math.max(0, minutesBetween(segments[i].arrivalTime, segments[i + 1].departureTime));
}

/** "Aktarmasız" (same word as INTERNAL and the order card, live 31.12) or "1 aktarma (IST, 1 sa 20 dk)"; several stops are listed with " · ". */
export function stopsText(segments: DuffelSegment[] | null | undefined, t: TFn = trT): string {
  // i2: technical stops (same flight, the plane lands on the way) explain a longer time for the same flight number
  const tech = (segments ?? []).flatMap(s => s.technicalStops ?? []).filter(Boolean);
  const techText = tech.length ? t('{count} ara iniş ({stops}), uçak değişmez', { count: tech.length, stops: tech.join(', ') }) : '';
  if (!segments || segments.length <= 1) return techText ? `${t('Aktarmasız')}, ${techText}` : t('Aktarmasız');
  const stops = segments.slice(0, -1).map((s, i) => `${s.arrivalAirport}, ${minutesText(layoverMinutes(segments, i), t)}`);
  const changes = t('{count} aktarma ({stops})', { count: stops.length, stops: stops.join(' · ') });
  return techText ? `${changes}, ${techText}` : changes;
}

/** Total journey time of an offer: durationMinutes, else first departure to last arrival. */
export function totalDurationText(o: { durationMinutes?: number | null; departureTime: string; arrivalTime: string }, t: TFn = trT): string {
  const m = typeof o.durationMinutes === 'number' ? o.durationMinutes : minutesBetween(o.departureTime, o.arrivalTime);
  return Number.isFinite(m) && m > 0 ? minutesText(m, t) : '';
}

/** "Kabin bagajı · 1 kayıtlı bagaj", null when the supplier gave no baggage data. */
export function baggageText(b: OfferBaggage | null | undefined, t: TFn = trT): string | null {
  if (!b || (b.carryOn == null && b.checked == null)) return null;
  const parts: string[] = [];
  if ((b.carryOn ?? 0) > 0) parts.push(t('Kabin bagajı'));
  if ((b.checked ?? 0) > 0) parts.push(b.checked === 1 ? t('Kayıtlı bagaj') : t('{count} kayıtlı bagaj', { count: b.checked ?? 0 }));
  return parts.length > 0 ? parts.join(' · ') : t('Bagaj dahil değil');
}

/** 1250 -> "1.250,00 TL". */
export function tlText(v: number): string {
  return `${v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`;
}

/**
 * "İade edilebilir, havayolu kuralına göre ceza en çok 1.250,00 TL. …", "İade edilemez", null when the fare has no rule.
 * y9 (01.01.2027): the offer's penalty is the airline's stated rule at search; the cancel screen asks Duffel for the real
 * refund (a Duffel test order refunds in full), so the list names the rule as a maximum and points to the cancel screen.
 */
export function refundText(c: FareCondition | null | undefined, t: TFn = trT): string | null {
  if (!c || c.allowed == null) return null;
  if (!c.allowed) return t('İade edilemez');
  return c.penaltyTry != null && c.penaltyTry > 0 ? t('İade edilebilir, havayolu kuralına göre ceza en çok {amount}. Kesin iade tutarını iptal ekranı havayolundan alır.', { amount: tlText(c.penaltyTry) }) : t('İade edilebilir');
}

/** "Değişiklik yapılabilir (ceza 500,00 TL)", "Değişiklik yapılamaz", null when unknown. */
export function changeText(c: FareCondition | null | undefined, t: TFn = trT): string | null {
  if (!c || c.allowed == null) return null;
  if (!c.allowed) return t('Değişiklik yapılamaz');
  return c.penaltyTry != null && c.penaltyTry > 0 ? t('Değişiklik yapılabilir (ceza {amount})', { amount: tlText(c.penaltyTry) }) : t('Değişiklik yapılabilir');
}

/** "2026-12-08" -> "08.12.2026". */
export function dotDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

/** "Fiyat 102,40 USD üzerinden TCMB döviz satış kuru (51,0468, 08.12.2026) ile hesaplandı." Null for TRY or missing data. */
export function fxNote(o: { supplierCurrency?: string | null; supplierTotal?: number | null; fxRate?: number | null; fxDate?: string | null }, t: TFn = trT): string | null {
  if (!o.supplierCurrency || o.supplierCurrency === 'TRY' || o.supplierTotal == null || o.fxRate == null || !o.fxDate) return null;
  const amount = o.supplierTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const rate = o.fxRate.toLocaleString('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  return t('Fiyat {amount} {currency} üzerinden TCMB döviz satış kuru ({rate}, {date}) ile hesaplandı.', { amount, currency: o.supplierCurrency, rate, date: dotDate(o.fxDate) });
}

/** Fields the passenger form must ask for; DUFFEL always asks the first four. */
export function needsField(fields: string[] | null | undefined, field: PassengerField): boolean {
  return Array.isArray(fields) && fields.includes(field);
}

/** Whole years on `day` (yyyy-mm-dd) for a birth date (yyyy-mm-dd), NaN for bad input. */
export function ageOn(birth: string, day: string): number {
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth), d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!b || !d) return NaN;
  let age = Number(d[1]) - Number(b[1]);
  if (Number(d[2]) < Number(b[2]) || (Number(d[2]) === Number(b[2]) && Number(d[3]) < Number(b[3]))) age -= 1;
  return age;
}

/** Error text for the birth date, or null. Adults are 18 or older on the departure day. */
export function birthDateError(birth: string, departureDay: string, t: TFn = trT): string | null {
  if (!birth) return t('Doğum tarihini girin.');
  const age = ageOn(birth, departureDay);
  if (!Number.isFinite(age) || age < 0 || age > 120) return t('Doğum tarihi geçersiz.');
  return age < 18 ? t(AGE_UNSUPPORTED_TEXT) : null;
}

/** Phone as E.164: "0532 111 22 33" -> "+905321112233"; keeps a typed "+" country code. Null when it cannot be one. */
export function normalizePhone(raw: string): string | null {
  let t = raw.replace(/[\s().-]/g, '');
  if (t.startsWith('00')) t = `+${t.slice(2)}`;
  else if (t.startsWith('0') && /^0\d{10}$/.test(t)) t = `+90${t.slice(1)}`;
  else if (/^5\d{9}$/.test(t)) t = `+90${t}`;
  return /^\+[1-9]\d{7,14}$/.test(t) ? t : null;
}

export const emailOk = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

export type PassengerGender = 'MALE' | 'FEMALE';
export const GENDER_LABEL: Record<PassengerGender, string> = { MALE: 'Bay', FEMALE: 'Bayan' };

export interface DuffelPassengerInput {
  gender: PassengerGender | '';
  birthDate: string;
  email: string;
  phone: string;
  passportNumber: string;
  passportCountry: string;
  passportExpiry: string;
}

export const emptyDuffelPassenger = (email = ''): DuffelPassengerInput =>
  ({ gender: '', birthDate: '', email, phone: '+90 ', passportNumber: '', passportCountry: '', passportExpiry: '' });

/** First error of the Duffel passenger fields, or null. `departureDay` is the offer's departure date (yyyy-mm-dd). */
/** `birthCheck` replaces the adult-only birth date rule (D115 typed passengers: child, infant, adult 12+). */
export function duffelPassengerError(p: DuffelPassengerInput, departureDay: string, fields: string[] | null | undefined, birthCheck?: (birth: string) => string | null, t: TFn = trT): string | null {
  if (!p.gender) return t('Unvanı seçin (Bay veya Bayan).');
  const birth = birthCheck ? birthCheck(p.birthDate) : birthDateError(p.birthDate, departureDay, t);
  if (birth) return birth;
  if (!emailOk(p.email)) return t('Geçerli bir e-posta adresi girin.');
  if (!normalizePhone(p.phone)) return t('Telefonu +90 ile başlayan uluslararası biçimde girin, örneğin +905321112233.');
  if (needsField(fields, 'PASSPORT')) {
    if (!/^[A-Za-z0-9]{5,20}$/.test(p.passportNumber.trim())) return t('Pasaport numarasını girin.');
    if (!/^[A-Za-z]{2}$/.test(p.passportCountry.trim())) return t('Pasaportu veren ülkenin iki harfli kodunu girin, örneğin TR.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.passportExpiry) || p.passportExpiry < departureDay) return t('Pasaportun son geçerlilik tarihi uçuş gününden önce olamaz.');
  }
  return null;
}

/** Request fields of the Duffel passenger (section 5 API); passport fields only when the offer asks for them. */
export function duffelPassengerPayload(p: DuffelPassengerInput, fields: string[] | null | undefined): Record<string, string> {
  const out: Record<string, string> = {
    passengerGender: p.gender,
    passengerBirthDate: p.birthDate,
    passengerEmail: p.email.trim(),
    passengerPhone: normalizePhone(p.phone) ?? p.phone.trim(),
  };
  if (needsField(fields, 'PASSPORT')) {
    out.passportNumber = p.passportNumber.trim();
    out.passportCountry = p.passportCountry.trim().toUpperCase();
    out.passportExpiry = p.passportExpiry;
  }
  return out;
}

/** Turkish texts of the Duffel specific API error codes. */
export const DUFFEL_ERROR_MESSAGES: Record<string, string> = {
  SCHEDULE_CHANGED: 'Uçuş saatleri değişti, lütfen yeniden arama yapın.',
  PASSENGER_DATA_INVALID: 'Yolcu bilgileri havayolu tarafından kabul edilmedi, kimlikteki gibi kontrol edin.',
  PASSENGER_DATA_REQUIRED: 'Yolcu bilgileri eksik, istenen tüm alanları doldurun.',
  PASSENGER_AGE_UNSUPPORTED: AGE_UNSUPPORTED_TEXT,
  SUPPLIER_UNAVAILABLE: 'Havayolu sistemine şu an ulaşılamıyor, biraz sonra yeniden deneyin.',
  REFUND_QUOTE_EXPIRED: REFUND_QUOTE_EXPIRED_TEXT,
  CANCEL_NOT_AVAILABLE: CANCEL_NOT_AVAILABLE_TEXT,
  SEAT_UNAVAILABLE: SEAT_UNAVAILABLE_TEXT,
  BAG_UNAVAILABLE: BAG_UNAVAILABLE_TEXT,
  PASSENGER_COUNT_MISMATCH: 'Bu teklif farklı bir yolcu sayısı için. Lütfen yeniden arama yapın.',
  INVALID_CABIN: 'Geçersiz kabin seçimi. Lütfen yeniden arama yapın.',
  // PERSONA-FIXES-CONTRACT 7.4 (seat service 422)
  SEAT_EXIT_ROW: 'Acil çıkış sırası 18 yaşından küçükler ve kucağında bebek olan yolcular için seçilemez.',
};


export interface CancelQuote {
  quoteId: string;
  refundTry: number;
  refundTo: string;
  expiresAt: string;
  supplierRefund?: number | null;
  supplierCurrency?: string | null;
}

/** Line shown to the customer before they confirm: the amount, or the airline credit text. */
export function refundQuoteText(q: Pick<CancelQuote, 'refundTry' | 'refundTo'>, t: TFn = trT): string {
  if (q.refundTo === 'airline_credits') return t(AIRLINE_CREDIT_TEXT);
  return t('İade tutarı: {amount}. Hizmet bedeli iade edilmez.', { amount: tlText(q.refundTry) });
}

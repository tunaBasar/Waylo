/**
 * Tours of travel agencies (DECISIONS-3112-CONTRACT 8): API of package-booking-service plus the pure rules the screens
 * share (labels, draft validation, party price preview, guardian rule under 18). The server checks everything again;
 * these helpers only keep the errors in the form. Twin of mobile/lib/tours.ts (same names and behaviour).
 */
import { api, ApiError } from './api';
import type { BuyerFacts, TourInsurance, TourSale } from './tour-trust';

const enc = encodeURIComponent;

/** Turkish texts for the tour error codes (the server answers in English for logs). */
export const TOUR_ERROR_TEXT: Record<string, string> = {
  TOUR_NOT_FOUND: 'Tur bulunamadı.',
  DEPARTURE_NOT_FOUND: 'Kalkış tarihi bulunamadı.',
  TOUR_NOT_EDITABLE: 'Bu tur şu an düzenlenemez. Önce yayından veya incelemeden geri çekin.',
  TOUR_STATE: 'Bu işlem turun şu anki durumunda yapılamaz.',
  TOUR_LIMIT: 'Bu sınırı aştınız.',
  TOUR_INVALID: 'Bazı alanlar eksik veya hatalı.',
  AGENCY_NOT_VERIFIED: 'Acentenin onaylı bir TÜRSAB belgesi yok.',
  PHOTO_NOT_APPROVED: 'Önce en az bir kapak fotoğrafını onaylayın.',
  DEPARTURE_NOT_ON_SALE: 'Bu kalkış tarihi satışta değil.',
  TOUR_SOLD_OUT: 'Bu kalkışta yeterli boş yer kalmadı.',
  TOUR_HOLD_GONE: 'Ayırmanızın süresi doldu. Turu yeniden sepete ekleyin.',
  CART_ITEM_EXPIRED: 'Ayırmanızın süresi doldu. Turu yeniden sepete ekleyin.',
  INVALID_IDENTITY: 'Kimlik numarasını kontrol edin.',
  GUARDIAN_REQUIRED: '18 yaşından küçük katılımcı için veli adı ve telefonu gerekir.',
  INVALID_PHONE: 'Telefon numarasını kontrol edin.',
  INVALID_BIRTH_DATE: 'Doğum tarihi eksik veya geçersiz.',
  AGE_NOT_ALLOWED: 'Katılımcının yaşı bu turun yaş sınırının dışında.',
  SINGLE_ROOM_NOT_OFFERED: 'Bu turda tek kişilik oda sunulmuyor.',
  TOUR_PARTY_INVALID: 'Katılımcı bilgilerini kontrol edin.',
  DUPLICATE_IDENTITY: 'Aynı kimlik numarası iki kez girildi.',
  INVALID_TAX_NUMBER: 'Vergi numarası 10, T.C. kimlik numarası 11 haneli olmalıdır.',
  UNSUPPORTED_FILE_TYPE: 'Bu dosya türü kabul edilmiyor.',
  FILE_TOO_LARGE: 'Dosya 10 MB sınırını aşıyor.',
  INSURANCE_MISSING: 'Acentenin onaylı ve geçerli zorunlu paket tur sigortası yok.',
};

export function tourErrorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return 'Bu işlem için yetkiniz yok.';
    const text = err.code ? TOUR_ERROR_TEXT[err.code] : undefined;
    const n = passengerNumber(err.message);
    if (text) return n ? `${n}. katılımcı: ${text}` : text;
  }
  return fallback;
}

export type TourStatus = 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED' | 'ARCHIVED';
export type DepartureState = 'OPEN' | 'GUARANTEED' | 'CLOSED' | 'CANCELLED';
export type PhotoReview = 'PENDING' | 'APPROVED' | 'REJECTED';
export type AgencyDocType = 'TURSAB_CERTIFICATE' | 'TAX_CERTIFICATE' | 'PACKAGE_TOUR_INSURANCE';

export interface PlanDay {
  day: number; title: string; text: string | null;
  /** TOUR-TRUST-CONTRACT 2: meals of the day as ticks, absent or null = not stated (old tours). */
  breakfast?: boolean | null; lunch?: boolean | null; dinner?: boolean | null;
}

export interface TourRequest {
  title: string; summary: string; description: string | null; departureCity: string; places: string[];
  days: number; nights: number; plan: PlanDay[]; included: string[]; excluded: string[];
  meetingPoint: string | null; languages: string | null; minAge: number | null; maxAge: number | null;
  accessibilityNote: string | null; freeCancelDays: number | null; priceAdult: number; priceChild: number | null;
  childMaxAge: number | null; singleSupplement: number | null;
  /** TOUR-TRUST-CONTRACT 2: optional buyer facts, null on old tours. */
  facts?: BuyerFacts | null;
}

export interface TourPhoto { id: string; position: number; review: PhotoReview; rejectReason: string | null; url: string }

export interface TourDeparture {
  id: string; date: string; time: string; capacity: number; free: number; sold: number;
  priceAdult: number | null; priceChild: number | null; minPeople: number | null; state: DepartureState; cancelReason: string | null;
  /** Refunds of a cancelled departure still running (crocodile 31.12). */
  refundsRunning?: number;
  /** Public departures: the last free cancellation day (departure date minus freeCancelDays), Istanbul. */
  freeCancelUntil?: string | null;
  /** DECISIONS-3112 8.4a: last day to decide about the minimum (start minus 20 days), null without a minimum. */
  decisionDate?: string | null;
  /** The decision day passed, the minimum is not reached and nothing was decided: no new bookings until then. */
  decisionPending?: boolean;
}

export interface ManagedTour extends Omit<TourRequest, 'description'> {
  id: string; organizationId: string; agencyName: string; status: TourStatus; rejectionReason: string | null;
  description: string | null; currency: string; photos: TourPhoto[]; departures: TourDeparture[];
  submittedAt: string | null; publishedAt: string | null; updatedAt: string;
}

export interface TourCard {
  id: string; title: string; summary: string; departureCity: string; places: string[]; days: number; nights: number;
  priceFrom: number; currency: string; coverUrl: string | null; nextDeparture: string | null; agencyName: string;
  /** D127: the shown departure (the first of the date range) is certain, its minimum and confirmed places; absent on older servers */
  guaranteed?: boolean; minPeople?: number | null; sold?: number | null;
  /** s4: adult price of the next departure, absent on older servers */
  nextDeparturePrice?: number | null;
}

export interface PublicTour extends Omit<TourRequest, 'description'> {
  id: string; description: string | null; currency: string; photoUrls: string[]; departures: TourDeparture[];
  /** Credit per photoUrls entry, same order ("Fotoğraf: …"), null = nothing to show. */
  photoCredits?: (string | null)[] | null;
  agencyName: string; tursabNumber: string | null;
  /** TOUR-TRUST-CONTRACT 1: the agency's valid compulsory package tour insurance, null or absent when none yet. */
  insurance?: TourInsurance | null;
}

export interface AgencyDocument {
  id: string; organizationId: string; type: AgencyDocType; documentNumber: string; validUntil: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED'; rejectReason: string | null; fileName: string; createdAt: string;
  /** PACKAGE_TOUR_INSURANCE only: insurer and start of the policy (documentNumber = policy number). */
  insurer?: string | null; validFrom?: string | null;
}

export interface ManifestRow {
  holdId: string; orderId: string; name: string; age: number; identity: string; guardian: string | null;
  status: string; contactPhone: string | null;
}

export interface Traveller {
  firstName: string; lastName: string; identityType: 'TCKN' | 'PASSPORT'; identityNumber: string;
  nationality: string | null; birthDate: string; guardianName: string | null; guardianPhone: string | null;
  /** 1-based number of an adult of this purchase chosen as guardian. */
  guardianOf: number | null;
  /** TOUR-TRUST-CONTRACT 3: this adult sleeps in a single room. */
  singleRoom?: boolean;
  /** z3: an adult's own phone for the guide (optional); a child is reached through the guardian. */
  phone?: string | null;
}

export interface CancelResult { departure: TourDeparture; refundedHolds: number; releasedHolds: number; failedHolds: number }

// ---- labels ----

export const TOUR_STATUS_LABEL: Record<TourStatus, string> = {
  DRAFT: 'Taslak', PENDING_REVIEW: 'İncelemede', PUBLISHED: 'Yayında', REJECTED: 'Geri gönderildi', ARCHIVED: 'Arşivde',
};

export const TOUR_STATUS_TONE: Record<TourStatus, 'success' | 'warning' | 'error' | 'neutral'> = {
  DRAFT: 'neutral', PENDING_REVIEW: 'warning', PUBLISHED: 'success', REJECTED: 'error', ARCHIVED: 'neutral',
};

export const DEPARTURE_STATE_LABEL: Record<DepartureState, string> = {
  OPEN: 'Satışta', GUARANTEED: 'Kesin hareket', CLOSED: 'Satışa kapalı', CANCELLED: 'İptal edildi',
};

export const PHOTO_REVIEW_LABEL: Record<PhotoReview, string> = { PENDING: 'İncelemede', APPROVED: 'Onaylandı', REJECTED: 'Reddedildi' };

export const AGENCY_DOC_LABEL: Record<AgencyDocType, string> = {
  TURSAB_CERTIFICATE: 'TÜRSAB belgesi',
  TAX_CERTIFICATE: 'Vergi levhası',
  PACKAGE_TOUR_INSURANCE: 'Zorunlu paket tur sigortası',
};

// ---- formatting ----

export function formatTry(n: number | null | undefined, locale = 'tr-TR'): string {
  if (n == null || !Number.isFinite(n)) return '';
  const digits = n.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return locale.startsWith('tr') ? `${digits} TL` : `₺${digits}`;
}

/** "3 gün, 2 gece" or "1 gün" for a day tour. */
export function durationText(days: number, nights: number): string {
  return nights > 0 ? `${days} gün, ${nights} gece` : `${days} gün`;
}

/** dd.MM.yyyy from an ISO date (no time zone shift). */
export function formatDate(iso: string | null | undefined, locale = 'tr-TR'): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  if (!(y && m && d)) return '';
  return locale.startsWith('tr') ? `${d}.${m}.${y}` : `${d}/${m}/${y}`;
}

export function departureText(d: Pick<TourDeparture, 'date' | 'time'>, locale = 'tr-TR'): string {
  return `${formatDate(d.date, locale)} ${d.time.slice(0, 5)}`;
}

/**
 * Tour form hint (TourService: freeCancelDays 1 to 30, Paket Tur Sözleşmeleri Yönetmeliği m.16): what may be entered and what
 * it does for the customer.
 */
export const FREE_CANCEL_DAYS_HINT =
  '1 ile 30 arasında bir gün sayısı girin. 30 yasal sınırdır: kalkıştan 30 gün ve daha önce yapılan iptalde ücretin tamamı her durumda iade edilir, bu yüzden 30\'dan büyük bir sayı girilemez. '
  + 'Daha az gün seçebilirsiniz: örneğin 7 girerseniz müşteri kalkıştan 7 gün öncesine kadar ücretsiz iptal eder ve ödediği tutarın tamamı iade edilir. Bu süreden sonra iade yapılmaz.';

/** The cancellation line of the tour page (Paket Tur Sözleşmeleri Yönetmeliği m.16: at least 30 days, empty = 30). */
export function cancelTermsText(freeCancelDays: number | null): string {
  return `Hareketten ${freeCancelDays ?? 30} gün öncesine kadar ücretsiz iptal. Sonrasında siz iptal ederseniz iade yapılmaz. Öngöremediğiniz zorunlu bir durumda destek sayfasından yazın (Yönetmelik m.16/4).`;
}

/** What the agency's cancellation means for the customer (8.4). */
export const AGENCY_CANCEL_NOTE = 'Acente turu iptal ederse ödediğiniz tutarın tamamı iade edilir.';

/** The i18n helper `t` of useT (lib/i18n-context, app i18n/LanguageContext). */
export type Translate = (text: string, values?: Readonly<Record<string, string | number>>) => string;

/** durationText through the translation keys. */
export function durationLabel(t: Translate, days: number, nights: number): string {
  return nights > 0 ? `${t('{count} gün', { count: days })}, ${t('{count} gece', { count: nights })}` : t('{count} gün', { count: days });
}

/** cancelTermsText through the translation keys. */
export function cancelTermsLabel(t: Translate, freeCancelDays: number | null): string {
  return t('Hareketten {days} gün öncesine kadar ücretsiz iptal. Sonrasında siz iptal ederseniz iade yapılmaz. Öngöremediğiniz zorunlu bir durumda destek sayfasından yazın (Yönetmelik m.16/4).', { days: freeCancelDays ?? 30 });
}

/**
 * The cancellation line of one departure (crocodile 31.12): free until the end of the Istanbul day `freeCancelUntil`;
 * without the date, the day count.
 */
export function freeCancelLabel(t: Translate, freeCancelUntil: string | null | undefined, freeCancelDays: number | null,
                                today: string = istanbulToday()): string {
  // live 31.12: a departure whose free cancellation day has passed must not show a date in the past as a promise
  if (freeCancelUntil && freeCancelUntil < today) return t('Bu kalkış için ücretsiz iptal süresi doldu. Siz iptal ederseniz iade yapılmaz. Öngöremediğiniz zorunlu bir durumda destek sayfasından yazın (Yönetmelik m.16/4).');
  if (freeCancelUntil) return t('{date} gün sonuna kadar ücretsiz iptal. Sonrasında siz iptal ederseniz iade yapılmaz. Öngöremediğiniz zorunlu bir durumda destek sayfasından yazın (Yönetmelik m.16/4).', { date: formatDate(freeCancelUntil, t('Ocak') === 'Ocak' ? 'tr-TR' : 'en-GB') }); // one date form per language
  return t('Kalkıştan {days} gün öncesinin sonuna kadar ücretsiz iptal. Sonrasında siz iptal ederseniz iade yapılmaz. Öngöremediğiniz zorunlu bir durumda destek sayfasından yazın (Yönetmelik m.16/4).', { days: freeCancelDays ?? 30 });
}

/** Today in Istanbul as 'yyyy-MM-dd'. */
export function istanbulToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** KVKK line of the traveller form (DECISIONS-3112 6.2, 8.3): what is collected and who receives it. */
export const TOUR_KVKK_NOTE = 'Katılımcıların adı, kimlik veya pasaport numarası, doğum tarihi ve 18 yaşından küçükler için veli bilgisi tur için toplanır ve turu düzenleyen acenteye iletilir.';

// ---- rules ----

export const ADULT_AGE = 18;

/** Full years on the departure day; NaN for a bad date. */
export function ageOn(birthDate: string, day: string): number {
  const b = new Date(`${birthDate}T00:00:00Z`);
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(b.getTime()) || Number.isNaN(d.getTime())) return NaN;
  let age = d.getUTCFullYear() - b.getUTCFullYear();
  const m = d.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && d.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

export function needsGuardian(birthDate: string, departureDate: string): boolean {
  const a = ageOn(birthDate, departureDate);
  return Number.isFinite(a) && a < ADULT_AGE;
}

export interface PriceInfo { priceAdult: number; priceChild: number | null; childMaxAge: number | null; singleSupplement: number | null }

/** Same sum as the server (TourRules.check): child price up to childMaxAge, else the adult price, plus single rooms. */
export function partyTotal(price: PriceInfo, birthDates: string[], departureDate: string, singleRooms: number): number {
  let total = 0;
  for (const b of birthDates) {
    const a = ageOn(b, departureDate);
    const child = price.priceChild != null && price.childMaxAge != null && Number.isFinite(a) && a <= price.childMaxAge;
    total += child ? price.priceChild! : price.priceAdult;
  }
  if (singleRooms > 0 && price.singleSupplement != null) total += price.singleSupplement * singleRooms;
  return Math.round(total * 100) / 100;
}

/** Departure price over the tour price. */
export function departurePrice(tour: PriceInfo, d: Pick<TourDeparture, 'priceAdult' | 'priceChild'>): PriceInfo {
  return { ...tour, priceAdult: d.priceAdult ?? tour.priceAdult, priceChild: d.priceChild ?? tour.priceChild };
}

const PHONE = /^\+?[0-9 ()-]{10,20}$/;

export type TravellerErrors = Partial<Record<keyof Traveller, string>>;

/** Errors per traveller, keyed by field, in the form (formal Turkish). */
export function validateTravellers(list: Traveller[], departureDate: string, today: string,
                                   limits: { minAge: number | null; maxAge: number | null }): TravellerErrors[] {
  return list.map((t, i) => {
    const e: TravellerErrors = {};
    if (!t.firstName.trim()) e.firstName = 'Adı yazın.';
    if (!t.lastName.trim()) e.lastName = 'Soyadı yazın.';
    if (t.identityType === 'TCKN' ? !/^[1-9][0-9]{10}$/.test(t.identityNumber.trim()) : !/^[A-Za-z0-9 ]{5,20}$/.test(t.identityNumber.trim())) {
      e.identityNumber = t.identityType === 'TCKN' ? 'T.C. kimlik numarası 11 haneli olmalıdır.' : 'Pasaport numarasını yazın.';
    }
    if (t.identityType === 'PASSPORT' && !/^[A-Za-z]{2}$/.test((t.nationality ?? '').trim())) e.nationality = 'Uyruğu seçin.';
    const age = t.birthDate ? ageOn(t.birthDate, departureDate) : NaN;
    if (!t.birthDate || !Number.isFinite(age) || t.birthDate > today || t.birthDate < '1900-01-01') {
      e.birthDate = 'Geçerli bir doğum tarihi girin.';
    } else if ((limits.minAge != null && age < limits.minAge) || (limits.maxAge != null && age > limits.maxAge)) {
      e.birthDate = 'Bu turun yaş sınırının dışında.';
    } else if (age < ADULT_AGE) {
      if (t.guardianOf != null) {
        const g = list[t.guardianOf - 1];
        if (!g || t.guardianOf - 1 === i || !g.birthDate || ageOn(g.birthDate, departureDate) < ADULT_AGE) {
          e.guardianOf = 'Veli olarak bu satın almadaki bir yetişkini seçin.';
        }
      } else if ((t.guardianName ?? '').trim().length < 2) {
        e.guardianName = '18 yaşından küçük katılımcı için veli adını yazın.';
      }
      if (!PHONE.test(guardianPhoneOf(t, list))) e.guardianPhone = 'Velinin telefon numarasını yazın.';
    } else if ((t.phone ?? '').trim() && !PHONE.test((t.phone ?? '').trim())) {
      e.phone = 'Telefon numarasını kontrol edin.';
    }
    return e;
  });
}

/** Passenger number from a server message "Passenger 2: ..." (GUARDIAN_REQUIRED, INVALID_BIRTH_DATE), else null. */
export function passengerNumber(message: string | null | undefined): number | null {
  const m = /Passenger (\d+):/.exec(message ?? '');
  return m ? Number(m[1]) : null;
}

export type TourFormErrors = Partial<Record<keyof TourRequest, string>>;

export function validateTour(r: TourRequest): TourFormErrors {
  const e: TourFormErrors = {};
  if (r.title.trim().length < 5 || r.title.trim().length > 100) e.title = 'Başlık 5 ile 100 karakter arasında olmalıdır.';
  if (r.summary.trim().length < 10 || r.summary.trim().length > 300) e.summary = 'Özet 10 ile 300 karakter arasında olmalıdır.';
  if (r.departureCity.trim().length < 2) e.departureCity = 'Kalkış şehrini yazın.';
  if (!Number.isInteger(r.days) || r.days < 1 || r.days > 60) e.days = 'Gün sayısı 1 ile 60 arasında olmalıdır.';
  if (!Number.isInteger(r.nights) || r.nights < 0 || r.nights > r.days) e.nights = 'Gece sayısı gün sayısını geçemez.';
  if (!(r.priceAdult > 0)) e.priceAdult = 'Yetişkin fiyatını yazın.';
  if (r.priceChild != null && r.childMaxAge == null) e.childMaxAge = 'Çocuk fiyatının geçerli olduğu yaşı yazın.';
  if (r.childMaxAge != null && (r.childMaxAge < 0 || r.childMaxAge > 17)) e.childMaxAge = 'Çocuk yaşı 0 ile 17 arasında olmalıdır.';
  if (r.minAge != null && r.maxAge != null && r.maxAge < r.minAge) e.maxAge = 'Üst yaş sınırı alt sınırdan küçük olamaz.';
  if (r.freeCancelDays == null || !Number.isInteger(r.freeCancelDays) || r.freeCancelDays < 1 || r.freeCancelDays > 30) {
    e.freeCancelDays = 'Gün sayısı 1 ile 30 arasında olmalıdır.';
  }
  return e;
}

/** Lines of a textarea (one entry per line, blanks dropped). */
export function lines(text: string): string[] {
  return text.split('\n').map(s => s.trim()).filter(Boolean);
}

// ---- API ----

/** Absolute URL of a public tour photo path ("/api/tours/{id}/photos/{photoId}"). */
export function tourPhotoSrc(path: string | null | undefined): string | null {
  if (!path) return null;
  return `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080'}${path}`;
}

/** One traveller as the server takes it. */
/** s4 item 10: a guardian who travels along gives the phone once; the child's guardian phone falls back to it. */
export function guardianPhoneOf(t: Traveller, list: Traveller[]): string {
  const own = (t.guardianPhone ?? '').trim();
  return own || (t.guardianOf != null ? (list[t.guardianOf - 1]?.phone ?? '').trim() : '');
}

export function travellerRequest(t: Traveller, _i = 0, list: Traveller[] = [t]) {
  return {
    firstName: t.firstName.trim(), lastName: t.lastName.trim(), identityType: t.identityType,
    identityNumber: t.identityNumber.replace(/\s/g, ''), nationality: t.identityType === 'PASSPORT' ? (t.nationality ?? '').trim().toUpperCase() : null,
    birthDate: t.birthDate, guardianName: t.guardianOf != null ? null : (t.guardianName?.trim() || null),
    guardianPhone: guardianPhoneOf(t, list) || null, guardianOf: t.guardianOf, ...(t.singleRoom ? { singleRoom: true } : {}),
    ...(t.phone?.trim() ? { phone: t.phone.trim() } : {}),
  };
}

/** One TOUR item of POST /api/orders/package (single tour order; the server takes price and dates from the hold). */
export function tourOrderRequest(departureId: string, travellers: Traveller[], singleRooms: number,
                                 contact: { phone: string; email: string }, promoCode?: string | null) {
  return {
    items: [{
      vertical: 'TOUR',
      contactPhone: contact.phone.trim(),
      contactEmail: contact.email.trim(),
      tour: { departureId, singleRooms, travellers: travellers.map(travellerRequest) },
    }],
    ...(promoCode && promoCode.trim() ? { promoCode: promoCode.trim() } : {}),
  };
}

/**
 * The cart item of a tour (lib/cart CartItem without id): the request is flat (travellers at the top, so the cart strips
 * the identity numbers before it stores anything, like bus passengers); `tour` is display only.
 */
export function tourCartItem(tour: Pick<PublicTour, 'id' | 'title' | 'agencyName' | 'tursabNumber' | 'freeCancelDays' | 'currency'>,
                             departure: Pick<TourDeparture, 'id' | 'date' | 'time' | 'freeCancelUntil'> & { minPeople?: number | null }, travellers: Traveller[],
                             singleRooms: number, contact: { phone: string; email: string }, total: number | null) {
  return {
    vertical: 'TOUR' as const,
    label: tour.title,
    amount: total,
    currency: tour.currency || 'TRY',
    place: tour.agencyName,
    tour: {
      tourId: tour.id, departureAt: `${departure.date}T${departure.time.slice(0, 5)}`, travellers: travellers.length,
      freeCancelUntil: departure.freeCancelUntil ?? null, freeCancelDays: tour.freeCancelDays ?? 30, tursabNumber: tour.tursabNumber,
      minPeople: departure.minPeople ?? null,
    },
    request: {
      contactPhone: contact.phone.trim(), contactEmail: contact.email.trim(), departureId: departure.id, singleRooms,
      travellers: travellers.map(travellerRequest),
    } as Record<string, unknown>,
  };
}

/** "Ayşe Yılmaz, Can Yılmaz" from the stored travellers of a cart item (names only). */
export function travellerNamesText(rows: unknown): string {
  if (!Array.isArray(rows)) return '';
  return rows.map(r => (r && typeof r === 'object' ? `${String((r as Traveller).firstName ?? '')} ${String((r as Traveller).lastName ?? '')}`.trim() : ''))
    .filter(Boolean).join(', ');
}

export const EMPTY_TRAVELLER: Traveller = {
  firstName: '', lastName: '', identityType: 'TCKN', identityNumber: '', nationality: null, birthDate: '',
  guardianName: null, guardianPhone: null, guardianOf: null,
};

const P = (orgId: string) => `/api/partner/organizations/${enc(orgId)}`;

export const tourApi = {
  list: (city?: string, page = 0) =>
    api.get<{ items: TourCard[]; page: number; size: number; total: number }>(`/api/tours?page=${page}${city ? `&city=${enc(city)}` : ''}`),
  /** D127: the list with its filters (query from tour-search tourApiQuery). */
  search: (query: string) => api.get<{ items: TourCard[]; page: number; size: number; total: number }>(`/api/tours?${query}`),
  /** D127: places and departure cities on sale now, for the suggestions. */
  places: () => api.get<{ name: string; tours: number }[]>('/api/tours/places'),
  get: (id: string) => api.get<PublicTour>(`/api/tours/${enc(id)}`),
  order: (body: ReturnType<typeof tourOrderRequest>) => api.post<{ id: string }>('/api/orders/package', body),
};

export const partnerTourApi = {
  list: (orgId: string) => api.get<ManagedTour[]>(`${P(orgId)}/tours`),
  get: (orgId: string, id: string) => api.get<ManagedTour>(`${P(orgId)}/tours/${enc(id)}`),
  create: (orgId: string, body: TourRequest) => api.post<ManagedTour>(`${P(orgId)}/tours`, body),
  update: (orgId: string, id: string, body: TourRequest) => api.put<ManagedTour>(`${P(orgId)}/tours/${enc(id)}`, body),
  submit: (orgId: string, id: string) => api.post<ManagedTour>(`${P(orgId)}/tours/${enc(id)}/submit`, {}),
  withdraw: (orgId: string, id: string) => api.post<ManagedTour>(`${P(orgId)}/tours/${enc(id)}/withdraw`, {}),
  archive: (orgId: string, id: string) => api.del(`${P(orgId)}/tours/${enc(id)}`),
  uploadPhoto: (orgId: string, id: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.postForm<TourPhoto>(`${P(orgId)}/tours/${enc(id)}/photos`, fd);
  },
  deletePhoto: (orgId: string, id: string, photoId: string) => api.del(`${P(orgId)}/tours/${enc(id)}/photos/${enc(photoId)}`),
  photoBlob: (orgId: string, id: string, photoId: string) => api.getBlob(`${P(orgId)}/tours/${enc(id)}/photos/${enc(photoId)}`),
  addDeparture: (orgId: string, id: string, body: Partial<TourDeparture> & { date: string; time: string; capacity: number }) =>
    api.post<TourDeparture>(`${P(orgId)}/tours/${enc(id)}/departures`, body),
  updateDeparture: (orgId: string, id: string, depId: string, body: Partial<TourDeparture>) =>
    api.put<TourDeparture>(`${P(orgId)}/tours/${enc(id)}/departures/${enc(depId)}`, body),
  setState: (orgId: string, id: string, depId: string, state: Exclude<DepartureState, 'CANCELLED'>) =>
    api.post<TourDeparture>(`${P(orgId)}/tours/${enc(id)}/departures/${enc(depId)}/state`, { state }),
  /** "Yine de yap": run the departure below its minimum (GUARANTEED). */
  goAnyway: (orgId: string, id: string, depId: string) =>
    api.post<TourDeparture>(`${P(orgId)}/tours/${enc(id)}/departures/${enc(depId)}/go`, {}),
  cancelDeparture: (orgId: string, id: string, depId: string, reason: string) =>
    api.post<CancelResult>(`${P(orgId)}/tours/${enc(id)}/departures/${enc(depId)}/cancel`, { reason }),
  travellers: (orgId: string, id: string, depId: string) =>
    api.get<ManifestRow[]>(`${P(orgId)}/tours/${enc(id)}/departures/${enc(depId)}/travellers`),
  documents: (orgId: string) => api.get<AgencyDocument[]>(`${P(orgId)}/agency-documents`),
  uploadDocument: (orgId: string, body: { file: File; type: AgencyDocType; documentNumber: string; validUntil: string | null; insurer?: string; validFrom?: string }) => {
    const fd = new FormData();
    fd.append('file', body.file);
    fd.append('type', body.type);
    fd.append('documentNumber', body.documentNumber);
    if (body.validUntil) fd.append('validUntil', body.validUntil);
    if (body.insurer) fd.append('insurer', body.insurer);
    if (body.validFrom) fd.append('validFrom', body.validFrom);
    return api.postForm<AgencyDocument>(`${P(orgId)}/agency-documents`, fd);
  },
  downloadDocument: (orgId: string, id: string) => api.getBlob(`${P(orgId)}/agency-documents/${enc(id)}/file`),
};

export const adminTourApi = {
  list: (status?: TourStatus) =>
    api.get<{ items: ManagedTour[]; page: number; size: number; total: number }>(`/api/admin/tours${status ? `?status=${status}` : ''}`),
  get: (id: string) => api.get<ManagedTour>(`/api/admin/tours/${enc(id)}`),
  publish: (id: string) => api.post<ManagedTour>(`/api/admin/tours/${enc(id)}/publish`, {}),
  reject: (id: string, reason: string) => api.post<ManagedTour>(`/api/admin/tours/${enc(id)}/reject`, { reason }),
  photoBlob: (photoId: string) => api.getBlob(`/api/admin/tours/photos/${enc(photoId)}`),
  approvePhoto: (photoId: string) => api.post<TourPhoto>(`/api/admin/tours/photos/${enc(photoId)}/approve`, {}),
  rejectPhoto: (photoId: string, reason: string) => api.post<TourPhoto>(`/api/admin/tours/photos/${enc(photoId)}/reject`, { reason }),
  documents: (status?: string) => api.get<AgencyDocument[]>(`/api/admin/agency-documents${status ? `?status=${status}` : ''}`),
  documentBlob: (id: string) => api.getBlob(`/api/admin/agency-documents/${enc(id)}/file`),
  approveDocument: (id: string) => api.post<AgencyDocument>(`/api/admin/agency-documents/${enc(id)}/approve`, {}),
  rejectDocument: (id: string, reason: string) => api.post<AgencyDocument>(`/api/admin/agency-documents/${enc(id)}/reject`, { reason }),
};

/** The tour facts of an order item (DECISIONS-3112 8.3). */
export interface TourOrderFacts {
  agencyName?: string | null; tursabNumber?: string | null; pickupAt?: string | null; returnAt?: string | null;
  adults?: number | null; childrenCount?: number | null;
  tourTravellers?: { name: string; type: 'ADULT' | 'CHILD' }[] | null; tourMeetingPoint?: string | null;
  /** TOUR-TRUST-CONTRACT 3: what the buyer was shown at the sale. */
  tourSale?: TourSale | null;
}

/** "01.05.2027 09:30": the order API sends tour times as Istanbul local ('yyyy-MM-ddTHH:mm[:ss]'), older rows with an offset. */
/** "30.01.2027": the day of a tour time (Istanbul local as sent, or an instant shown in Istanbul). */
const istanbulDay = (iso: string, locale = 'tr-TR'): string => {
  const local = /^(\d{4}-\d{2}-\d{2})T/.exec(iso);
  const zoned = /(Z|[+-]\d{2}:\d{2})$/.test(iso);
  return new Intl.DateTimeFormat(locale, { timeZone: local && !zoned ? 'UTC' : 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' })
    .format(new Date(local && !zoned ? `${local[1]}T12:00:00Z` : iso));
};

const istanbulTime = (iso: string, locale = 'tr-TR'): string => {
  const local = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(iso);
  // an Istanbul local time is shown as it stands, whatever zone the device is in
  return new Intl.DateTimeFormat(locale, {
    timeZone: local ? 'UTC' : 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(local ? `${local[1]}:00Z` : iso)).replace(/\s+/, ' ');
};

/** Lines of the TOUR block on the order page; only known facts, never a sample. `t` and `locale` come from useT(). */
export function tourOrderLines(i: TourOrderFacts, t: Translate = (text, values) => text.replace(/\{(\w+)\}/g, (all, k: string) => (values && k in values ? String(values[k]) : all)), locale = 'tr-TR'): string[] {
  const out: string[] = [];
  if (i.agencyName) {
    out.push(i.tursabNumber ? t('Düzenleyen acente: {agency}, TÜRSAB belge no {tursabNumber}', { agency: i.agencyName, tursabNumber: i.tursabNumber })
      : t('Düzenleyen acente: {agency}', { agency: i.agencyName }));
  }
  if (i.pickupAt) out.push(t('Kalkış: {time}', { time: istanbulTime(i.pickupAt, locale) }));
  // the return is the last day of the program, not a time (the hold stores its end of day as 23:59)
  if (i.returnAt) out.push(t('Dönüş: {time}', { time: istanbulDay(i.returnAt, locale) }));
  if (i.tourMeetingPoint) out.push(t('Buluşma noktası: {place}', { place: i.tourMeetingPoint }));
  const names = (i.tourTravellers ?? []).filter(x => x && x.name)
    .map(x => (x.type === 'CHILD' ? t('{name} (çocuk)', { name: x.name }) : t('{name} (yetişkin)', { name: x.name }))).join(', ');
  const people = names || [i.adults ? t('{count} yetişkin', { count: i.adults }) : '', i.childrenCount ? t('{count} çocuk', { count: i.childrenCount }) : ''].filter(Boolean).join(', ');
  if (people) out.push(t('Katılımcılar: {people}', { people }));
  out.push(t(AGENCY_CANCEL_NOTE));
  return out;
}

/** s4: the card names the cheapest price and, when it differs, the price of the next departure. */
export function cardPriceText(t: (key: string, params?: Record<string, string | number>) => string,
  card: { priceFrom: number; nextDeparturePrice?: number | null }, money: (n: number) => string): string {
  const next = card.nextDeparturePrice;
  return next != null && Number(next) !== Number(card.priceFrom)
    ? t('Kişi başı {price}\'den, en yakın kalkış {next}', { price: money(card.priceFrom), next: money(next) })
    : t('Kişi başı {price}\'den başlayan', { price: money(card.priceFrom) });
}

/** Clock times named in a text ("05:30", "6.00", "Sabah 06:00"), as HH:MM. */
export function hoursIn(text: string | null | undefined): string[] {
  const out: string[] = [];
  for (const m of (text ?? '').matchAll(/(?<![\d:.])([01]?\d|2[0-3])[:.]([0-5]\d)(?![\d:.])/g)) {
    const h = `${m[1].padStart(2, '0')}:${m[2]}`;
    if (!out.includes(h)) out.push(h);
  }
  return out;
}

/**
 * s4: the meeting point names 05:30, the first day of the programme "Sabah 06:00 otogar buluşma". Warning text for the
 * editor when both name an hour and none of the first day's hours is a meeting hour, else null.
 */
export function meetingHourWarning(meetingPoint: string | null | undefined, firstDay: string | null | undefined): string | null {
  const meet = hoursIn(meetingPoint);
  const day = hoursIn(firstDay);
  if (meet.length === 0 || day.length === 0 || day.some(h => meet.includes(h))) return null;
  return `Buluşma saati ${meet.join(', ')}, programın 1. günü ise ${day.join(', ')} diyor. Müşteri hangisine uyacağını bilemez; ikisini aynı saate getirin.`;
}

/**
 * DECISIONS-3112-CONTRACT 7.2 to 7.4 group requests: pure helpers and texts. Twin of mobile/src/features/group/groupRequest.ts
 * (same names, same behaviour). The server (crm-service GroupRequestService) checks the same rules again.
 */
import type { AgeGroups, GroupMessage, Institution, OfferDetails, OfferSums } from './group-offer';

export type GroupStatus = 'NEW' | 'IN_REVIEW' | 'OFFERED' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CLOSED';
export type OrganizationKind = 'COMPANY' | 'SCHOOL' | 'ASSOCIATION' | 'PUBLIC' | 'SPORTS' | 'FAMILY' | 'OTHER';
export type GroupNeed = 'HOTEL' | 'BUS' | 'FLIGHT' | 'CAR' | 'TOUR';
export type Flexibility = 'EXACT' | 'FEW_DAYS' | 'FLEXIBLE';

export interface OfferLine { position: number; description: string; quantity: number; unitPrice: number; vatRate: number; amount: number; accommodationTaxRate?: number;
  /** w1-operasyon-4: the line's base and taxes from crm (GroupOfferSums.line); the lines add up to the sums. Older offers lack them. */
  base?: number | null; vat?: number | null; accommodationTax?: number | null }
export interface GroupOffer {
  id: string; status: 'SENT' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'SUPERSEDED'; lines: OfferLine[]; total: number; currency: string;
  validUntil: string; conditions: string | null; createdAt: string; decidedAt: string | null; expired: boolean;
  versionNo?: number; details?: OfferDetails | null; sums?: OfferSums | null;
}
export interface GroupRequest {
  id: string; status: GroupStatus; organizationKind: OrganizationKind; organizationName: string; needs: GroupNeed[];
  origin: string | null; destination: string; startDate: string; endDate: string; flexibility: Flexibility; adults: number;
  childrenAges: number[]; wheelchairUsers: number; specialNeeds: string | null; rooms: number | null; budget: string | null;
  note: string | null; contactName: string; contactPhone: string; contactEmail: string; internalNote: string | null;
  createdAt: string; updatedAt: string; offer: GroupOffer | null; passengerCount: number;
  institution?: Institution | null; ageGroups?: AgeGroups | null; people?: number; previousOffers?: GroupOffer[];
  messages?: GroupMessage[]; waitingForUs?: boolean;
  /** D152 (3): steps after acceptance, empty before. */
  steps?: GroupStep[];
}
export interface PassengerView {
  position: number; firstName: string; lastInitial: string; birthYear: number | null; gender: 'MALE' | 'FEMALE';
  identityType: 'TCKN' | 'PASSPORT'; maskedIdentity: string | null; nationality: string; room?: string | null;
}
/** D151 print list: full names and rooms only. */
export interface PrintPassenger { position: number; firstName: string; lastName: string; room: string | null }
export interface PrintList {
  requestId: string; organizationName: string; destination: string; startDate: string; endDate: string; rooms: number | null;
  people: number; passengers: PrintPassenger[];
}
export interface PassengerOne {
  firstName: string; lastName: string; birthDate: string; gender: string; tckn: string; passport: string; nationality: string; room: string;
}

/** Short request number like the orders show theirs: "#2864840b". */
export function requestCode(id: string): string {
  return `#${id.slice(0, 8)}`;
}

/** D151 rooms in the order they appear, with who is in each, and who has no room yet. */
export function roomGroups<T extends { room?: string | null }>(list: T[]): { rooms: { room: string; people: T[] }[]; noRoom: T[] } {
  const map = new Map<string, T[]>();
  const noRoom: T[] = [];
  for (const p of list) {
    if (!p.room) { noRoom.push(p); continue; }
    const k = p.room.toLocaleLowerCase('tr-TR');
    const g = map.get(k);
    if (g) g.push(p); else map.set(k, [p]);
  }
  return { rooms: [...map.values()].map(people => ({ room: people[0].room as string, people })), noRoom };
}

export const MONEY_MISMATCH_TEXT = 'Teklif {offered} kişi içindi, listenizde {listed} kişi var. Tutar kendiliğinden değişmez, Waylo\'ya yazın, yeni teklif gönderilir.';
export const MONEY_MISMATCH_QUESTION = 'Teklif {offered} kişi içindi, listemizde şimdi {listed} kişi var. Yeni teklif gönderebilir misiniz?';

/** D151 the people the offer was made for against the list, null when they match or nothing is known. */
export function peopleMismatch(offered: number | null | undefined, listed: number): { offered: number; listed: number } | null {
  if (!offered || listed <= 0 || offered === listed) return null;
  return { offered, listed };
}
export interface CheckedRow { line: number; ok: boolean; errors: string[]; passenger: PassengerView | null }
export interface PassengerCheck { rows: CheckedRow[]; fileErrors: string[]; saved: boolean; count: number }
export interface TravellerImport { added: number; duplicates: number; overLimit: number; rows: CheckedRow[]; fileErrors: string[] }

export const GROUP_LIMIT_LINK_TEXT = 'Daha kalabalık mısınız? Grup teklifi isteyin.';
export const GROUP_PAGE_TITLE = 'Kurumsal ve grup seyahatleri';
export const GROUP_PAGE_INTRO = 'Şirket, okul, dernek ya da kalabalık aile gruplarınız için otel, otobüs, uçak, araç ve tur ihtiyacınızı yazın. Operasyon ekibimiz talebinizi inceleyip size yazılı bir teklif gönderir.';
export const GROUP_GUEST_TEXT = 'Formu hesabınız olmadan doldurabilirsiniz. Göndermek için giriş yapmanızı isteyeceğiz, yazdıklarınız kaybolmaz.';
export const GROUP_SIGN_IN_AND_SEND = 'Giriş yapın ve teklif isteyin';
export const GROUP_PAYMENT_NOTE = 'Teklifi kabul ettiğinizde ödeme alınmaz. Ödemeyi ve sonraki adımları operasyon ekibimiz sizinle birlikte ayarlar.';
export const GROUP_SENT_TEXT = 'Talebiniz alındı. Teklif hazır olduğunda size e-posta göndereceğiz.';
export const PASSENGER_LIST_NOTE = 'Yolcu bilgileri şifreli saklanır, ekranda kısaltılmış görünür ve son seyahat gününden 30 gün sonra silinir.';
/** What the code does today with the participant list (COMPANY-CUSTOMERS 1.6): who sees which fields, when it is deleted. */
export const PASSENGER_DATA_WHO = 'Katılımcı listesinde ad, soyad, doğum tarihi, cinsiyet, T.C. kimlik ya da pasaport numarası ve uyruk bulunur. Listeyi siz kısaltılmış olarak (soyadının baş harfi, doğum yılı, kimlik numarasının son haneleri), Waylo operasyon ekibi tam olarak görür. Otel ve otobüs firması listeyi sistemden görmez, rezervasyon için gereken bilgileri operasyon ekibi iletir. Liste son seyahat gününden 30 gün sonra silinir.';
export const PASSENGER_COLUMNS_TEXT = 'Sütunlar: Ad, Soyad, Doğum tarihi (gg.aa.yyyy), Cinsiyet (K/E), T.C. kimlik no ya da Pasaport no ve Uyruk, isterseniz Oda (numara ya da kısa ad). Virgül, noktalı virgül ya da sekmeyle ayrılmış olabilir.';

export const ORG_KIND_LABEL: Record<OrganizationKind, string> = {
  COMPANY: 'Şirket', SCHOOL: 'Okul', ASSOCIATION: 'Dernek ya da vakıf', PUBLIC: 'Kamu kurumu', SPORTS: 'Spor kulübü',
  FAMILY: 'Aile ya da arkadaş grubu', OTHER: 'Diğer',
};
export const NEED_LABEL: Record<GroupNeed, string> = { HOTEL: 'Otel', BUS: 'Otobüs', FLIGHT: 'Uçak', CAR: 'Araç', TOUR: 'Tur' };
export const FLEX_LABEL: Record<Flexibility, string> = { EXACT: 'Tarihler kesin', FEW_DAYS: 'Birkaç gün oynayabilir', FLEXIBLE: 'Tarihler esnek' };
export const STATUS_LABEL: Record<GroupStatus, string> = {
  NEW: 'Alındı', IN_REVIEW: 'İnceleniyor', OFFERED: 'Teklif hazır', ACCEPTED: 'Kabul edildi', DECLINED: 'Reddedildi',
  EXPIRED: 'Teklifin süresi doldu', CLOSED: 'Kapatıldı',
};
export const STATUS_TONE: Record<GroupStatus, 'info' | 'warning' | 'success' | 'neutral' | 'error'> = {
  NEW: 'warning', IN_REVIEW: 'info', OFFERED: 'info', ACCEPTED: 'success', DECLINED: 'neutral', EXPIRED: 'neutral', CLOSED: 'neutral',
};
export const ORG_KINDS = Object.keys(ORG_KIND_LABEL) as OrganizationKind[];
export const NEEDS = Object.keys(NEED_LABEL) as GroupNeed[];
export const FLEXIBILITIES = Object.keys(FLEX_LABEL) as Flexibility[];

export interface GroupForm {
  organizationKind: OrganizationKind | ''; organizationName: string; needs: GroupNeed[]; origin: string; destination: string;
  startDate: string; endDate: string; flexibility: Flexibility; adults: string; childrenAges: string; wheelchairUsers: string;
  specialNeeds: string; rooms: string; budget: string; note: string; contactName: string; contactPhone: string; contactEmail: string;
}
export type GroupField = keyof GroupForm;
export type GroupErrors = Partial<Record<GroupField, string>>;

export const EMPTY_GROUP_FORM: GroupForm = {
  organizationKind: '', organizationName: '', needs: [], origin: '', destination: '', startDate: '', endDate: '', flexibility: 'EXACT',
  adults: '', childrenAges: '', wheelchairUsers: '', specialNeeds: '', rooms: '', budget: '', note: '', contactName: '',
  contactPhone: '', contactEmail: '',
};

/** "8, 12 7" gives [8, 12, 7]; null when an entry is not a whole age 0..17. Empty gives []. */
export function parseChildAges(raw: string): number[] | null {
  const parts = raw.split(/[\s,;]+/).filter(Boolean);
  const out: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,2}$/.test(p)) return null;
    const n = Number(p);
    if (n > 17) return null;
    out.push(n);
  }
  return out;
}

const squash = (s: string) => s.trim().replace(/[ \t]+/g, ' ');
const wholeOrNull = (s: string): number | null => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : null);

/** today: yyyy-mm-dd in Europe/Istanbul. extraPeople: the counts of the age groups (children and 65+, COMPANY-CUSTOMERS 1.6).
 * Returns the request body or the errors by field, in the server's order. */
export function validateGroupForm(f: GroupForm, today: string, extraPeople: number = 0): { body: Record<string, unknown> | null; errors: GroupErrors } {
  const e: GroupErrors = {};
  if (!f.organizationKind) e.organizationKind = 'Kurum türünü seçin.';
  const org = squash(f.organizationName);
  if (org.length < 2 || org.length > 150) e.organizationName = 'Kurum adını yazın (2 ile 150 karakter).';
  if (f.needs.length === 0) e.needs = 'En az bir ihtiyaç seçin.';
  const origin = squash(f.origin);
  if (origin && (origin.length < 2 || origin.length > 100)) e.origin = 'Nereden alanı 2 ile 100 karakter olmalı.';
  const destination = squash(f.destination);
  if (destination.length < 2 || destination.length > 100) e.destination = 'Nereye gideceğinizi yazın.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.startDate) || f.startDate < today) e.startDate = 'Başlangıç tarihi bugün ya da sonrası olmalı.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.endDate) || (f.startDate && f.endDate < f.startDate)) e.endDate = 'Bitiş tarihi başlangıçtan önce olamaz.';
  const adults = wholeOrNull(f.adults);
  if (adults === null || adults < 1 || adults > 2000) e.adults = 'Yetişkin sayısı 1 ile 2000 arasında olmalı.';
  const ages = parseChildAges(f.childrenAges);
  if (ages === null) e.childrenAges = 'Her çocuğun yaşı 0 ile 17 arasında olmalı. Yaşları virgülle ayırın.';
  const wheel = f.wheelchairUsers.trim() === '' ? 0 : wholeOrNull(f.wheelchairUsers);
  if (wheel === null || (adults !== null && ages !== null && wheel > adults + ages.length + extraPeople)) {
    e.wheelchairUsers = 'Tekerlekli sandalye kullanan kişi sayısı grup sayısını aşamaz.';
  }
  const rooms = f.rooms.trim() === '' ? null : wholeOrNull(f.rooms);
  if (f.rooms.trim() !== '' && (rooms === null || rooms < 1 || rooms > 1000)) e.rooms = 'Oda sayısı 1 ile 1000 arasında olmalı.';
  if (f.specialNeeds.trim().length > 1000) e.specialNeeds = 'Diğer ihtiyaçlar en fazla 1000 karakter olabilir.';
  if (f.budget.trim().length > 100) e.budget = 'Bütçe en fazla 100 karakter olabilir.';
  if (f.note.trim().length > 2000) e.note = 'Not en fazla 2000 karakter olabilir.';
  const contact = squash(f.contactName);
  if (contact.length < 2 || contact.length > 120) e.contactName = 'İletişim kurulacak kişinin adını yazın.';
  const phone = f.contactPhone.replace(/[\s()\-.]/g, '');
  if (!/^\+?\d{10,15}$/.test(phone)) e.contactPhone = 'Telefon numarası geçerli değil.';
  const email = f.contactEmail.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.contactEmail = 'Geçerli bir e-posta adresi yazın.';
  if (Object.keys(e).length > 0) return { body: null, errors: e };
  return {
    errors: e,
    body: {
      organizationKind: f.organizationKind, organizationName: org, needs: f.needs, origin: origin || null, destination,
      startDate: f.startDate, endDate: f.endDate, flexibility: f.flexibility, adults, childrenAges: ages, wheelchairUsers: wheel,
      specialNeeds: f.specialNeeds.trim() || null, rooms, budget: f.budget.trim() || null, note: f.note.trim() || null,
      contactName: contact, contactPhone: phone, contactEmail: email,
    },
  };
}

/** The customer may still answer the offer: sent, not expired, request waiting for the answer. */
/** The status to show: an offer whose validity has passed reads as expired before the nightly job flips it. */
export function shownStatus(r: Pick<GroupRequest, 'status'> & { offer?: { expired?: boolean } | null }): GroupStatus {
  return r.status === 'OFFERED' && r.offer?.expired ? 'EXPIRED' : r.status;
}

export function canAnswerOffer(r: GroupRequest | null | undefined): boolean {
  return !!r && r.status === 'OFFERED' && !!r.offer && r.offer.status === 'SENT' && !r.offer.expired;
}

export function canUploadPassengers(r: GroupRequest | null | undefined): boolean {
  return !!r && r.status === 'ACCEPTED';
}

/** Operations: requests that wait for work (the counter of the menu). */
export function isWaiting(s: GroupStatus): boolean {
  return s === 'NEW' || s === 'IN_REVIEW';
}

export interface OfferLineDraft { description: string; quantity: string; unitPrice: string; vatRate: string; accommodationTaxRate?: string }
export const EMPTY_OFFER_LINE: OfferLineDraft = { description: '', quantity: '1', unitPrice: '', vatRate: '20' };

/** "1.250,50" or "1250.50" gives 125050 kuruş; null when not a valid amount with at most two decimals. */
export function toKurus(raw: string): number | null {
  let s = raw.trim().replace(/\s/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [lira, kurus = ''] = s.split('.');
  return Number(lira) * 100 + Number((kurus + '00').slice(0, 2));
}

/** Offer total in kuruş (unit prices are VAT included); null when a line is not valid. */
export function offerTotalKurus(lines: OfferLineDraft[]): number | null {
  let total = 0;
  for (const l of lines) {
    const q = /^\d+$/.test(l.quantity.trim()) ? Number(l.quantity.trim()) : NaN;
    const u = toKurus(l.unitPrice);
    if (!Number.isFinite(q) || q < 1 || u === null) return null;
    total += q * u;
  }
  return total;
}

export function validateOffer(lines: OfferLineDraft[], validUntil: string, conditions: string, today: string):
  { body: Record<string, unknown> | null; error: string | null } {
  if (lines.length === 0) return { body: null, error: 'Teklife en az bir satır ekleyin.' };
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const d = squash(l.description);
    if (d.length < 2 || d.length > 300) return { body: null, error: `${i + 1}. satırın açıklamasını yazın.` };
    const q = /^\d+$/.test(l.quantity.trim()) ? Number(l.quantity.trim()) : 0;
    if (q < 1 || q > 100000) return { body: null, error: `${i + 1}. satırın adedi 1 ya da daha fazla olmalı.` };
    const u = toKurus(l.unitPrice);
    if (u === null) return { body: null, error: `${i + 1}. satırın birim fiyatı geçerli değil (KDV dahil, en fazla iki kuruş hanesi).` };
    const v = Number(l.vatRate.trim().replace(',', '.'));
    if (!/^\d+([.,]\d{1,2})?$/.test(l.vatRate.trim()) || v > 100) return { body: null, error: `${i + 1}. satırın KDV oranı 0 ile 100 arasında olmalı.` };
    const a = (l.accommodationTaxRate ?? '').trim().replace(',', '.');
    if (a !== '' && (!/^\d+(\.\d{1,2})?$/.test(a) || Number(a) > 10)) return { body: null, error: `${i + 1}. satırın konaklama vergisi oranı 0 ile 10 arasında olmalı.` };
    out.push({ description: d, quantity: q, unitPrice: (u / 100).toFixed(2), vatRate: v, accommodationTaxRate: a === '' ? 0 : Number(a) });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil) || validUntil < today) return { body: null, error: 'Geçerlilik tarihi bugün ya da sonrası olmalı.' };
  if (conditions.trim().length > 4000) return { body: null, error: 'Koşullar en fazla 4000 karakter olabilir.' };
  return { body: { lines: out, validUntil, conditions: conditions.trim() || null }, error: null };
}

/** "1.250,50 TL" from kuruş. */
export function formatKurus(k: number, lang: string = 'tr'): string {
  const lira = Math.floor(k / 100);
  const kurus = String(k % 100).padStart(2, '0');
  if (lang === 'en') return `₺${lira.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${kurus}`; // en-GB: lira first
  return `${lira.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${kurus} TL`;
}

export function formatTry(amount: number, lang: string = 'tr'): string {
  return formatKurus(Math.round(amount * 100), lang);
}

/** 31.12.2026 from 2026-12-31. */
export function formatDay(iso: string | null | undefined, lang: string = 'tr'): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return lang === 'en' ? `${d}/${m}/${y}` : `${d}.${m}.${y}`;
}

/** Today's date in Europe/Istanbul as yyyy-mm-dd. */
export function istanbulToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Default translator of the helpers: Turkish, placeholders filled (components pass useT's t). */
export type GroupTFn = (text: string, values?: Record<string, string | number>) => string;
const fill: GroupTFn = (s, v) => s.replace(/\{(\w+)\}/g, (m, k: string) => (v && k in v ? String(v[k]) : m));

export function peopleText(r: Pick<GroupRequest, 'adults' | 'childrenAges'> & { ageGroups?: AgeGroups | null }, t: GroupTFn = fill): string {
  const g = r.ageGroups;
  if (g) {
    const kids = (g.infants ?? 0) + (g.kids3to6 ?? 0) + (g.kids7to12 ?? 0) + (g.kids13to17 ?? 0) + r.childrenAges.length;
    const parts = [t('{count} yetişkin', { count: r.adults })];
    if (g.seniors) parts.push(t('{count} kişi 65 yaş ve üstü', { count: g.seniors }));
    if (kids) parts.push(t('{count} çocuk', { count: kids }));
    return parts.join(', ');
  }
  const kids = r.childrenAges.length;
  return kids > 0
    ? t('{adults} yetişkin, {count} çocuk ({ages} yaş)', { adults: r.adults, count: kids, ages: r.childrenAges.join(', ') })
    : t('{count} yetişkin', { count: r.adults });
}

export function passengerLine(p: PassengerView, t: GroupTFn = fill): string {
  const id = p.maskedIdentity ? `${p.identityType === 'PASSPORT' ? t('Pasaport') : t('T.C.')} ${p.maskedIdentity}` : '';
  return [`${p.firstName} ${p.lastInitial}`, p.birthYear ? String(p.birthYear) : '', p.gender === 'FEMALE' ? t('Kadın') : t('Erkek'), id, p.nationality]
    .filter(Boolean).join(', ');
}

export function passengerName(p: PassengerView): string {
  return `${p.firstName} ${p.lastInitial}`;
}

/** Bytes of a picked file as base64 (the server decodes UTF-8 or Windows-1254). */
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export const groupPaths = {
  mine: '/api/me/group-requests',
  one: (id: string) => `/api/me/group-requests/${encodeURIComponent(id)}`,
  accept: (id: string) => `/api/me/group-requests/${encodeURIComponent(id)}/accept`,
  decline: (id: string) => `/api/me/group-requests/${encodeURIComponent(id)}/decline`,
  passengers: (id: string) => `/api/me/group-requests/${encodeURIComponent(id)}/passengers`,
  passengerOne: (id: string) => `/api/me/group-requests/${encodeURIComponent(id)}/passengers/one`,
  passengerAt: (id: string, position: number) => `/api/me/group-requests/${encodeURIComponent(id)}/passengers/${position}`,
  passengerRoom: (id: string, position: number) => `/api/me/group-requests/${encodeURIComponent(id)}/passengers/${position}/room`,
  print: (id: string, kind: 'ROOMS' | 'PASSENGERS') => `/api/me/group-requests/${encodeURIComponent(id)}/passengers/print?kind=${kind}`,
  adminPrint: (id: string, kind: 'ROOMS' | 'PASSENGERS') => `/api/admin/group-requests/${encodeURIComponent(id)}/passengers/print?kind=${kind}`,
  template: '/api/me/group-requests/passenger-template',
  travellerImport: '/api/customers/me/travellers/import',
  adminList: (status?: GroupStatus | '') => `/api/admin/group-requests${status ? `?status=${status}` : ''}`,
  adminWaiting: '/api/admin/group-requests/waiting',
  adminOne: (id: string) => `/api/admin/group-requests/${encodeURIComponent(id)}`,
  adminReview: (id: string) => `/api/admin/group-requests/${encodeURIComponent(id)}/review`,
  adminNote: (id: string) => `/api/admin/group-requests/${encodeURIComponent(id)}/note`,
  adminOffer: (id: string) => `/api/admin/group-requests/${encodeURIComponent(id)}/offers`,
  adminClose: (id: string) => `/api/admin/group-requests/${encodeURIComponent(id)}/close`,
  adminStep: (id: string, step: string) => `/api/admin/group-requests/${encodeURIComponent(id)}/steps/${encodeURIComponent(step)}`,
  adminPassengers: (id: string) => `/api/admin/group-requests/${encodeURIComponent(id)}/passengers`,
  adminExport: (id: string) => `/api/admin/group-requests/${encodeURIComponent(id)}/passengers.csv`,
};

/** D152 (3): what comes after acceptance. Operations tick the manual ones, the passenger list follows the real list. */
export type GroupStepKey = 'ACCEPTED' | 'CONTRACT_SENT' | 'DEPOSIT_RECEIVED' | 'PASSENGERS_COMPLETE' | 'CONFIRMED';
export interface GroupStep { key: GroupStepKey; done: boolean; at: string | null; manual: boolean }
export const GROUP_STEP_LABEL: Record<GroupStepKey, string> = {
  ACCEPTED: 'Kabul edildi', CONTRACT_SENT: 'Sözleşme ve ödeme bilgisi gönderildi', DEPOSIT_RECEIVED: 'Kapora alındı',
  PASSENGERS_COMPLETE: 'Yolcu listesi tamam', CONFIRMED: 'Kesinleşti',
};

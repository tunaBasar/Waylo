/**
 * COMPANY-CUSTOMERS-CONTRACT 1 (D132): the group offer as a purchasing file. Pure helpers and texts. Twin of
 * mobile/src/features/group/group-offer.ts (same names, same behaviour, import-free). crm-service computes the
 * sums (GroupOfferSums); offerSumsPreview follows the same rule for the operations form before sending.
 */

/** The company values and labels of legal-company (LEGAL_COMPANY, COMPANY_LABELS) are passed in: this file imports nothing. */
type Company = Readonly<Record<string, string>>;

export type PaymentMethod = 'HAVALE' | 'KART' | 'VADE' | 'KAPORA';
export type MessageKind = 'QUESTION' | 'CHANGE' | 'ANSWER' | 'OPS_QUESTION';

export interface VatSum { rate: number; base: number; amount: number }
export interface OfferSums { base: number; vat: VatSum[]; vatTotal: number; accommodationTax: number; total: number; people: number; perPerson: number | null }
export interface OfferDetails {
  hotelName: string | null; hotelStars: number | null; transportCompany: string | null; programme: string | null;
  included: string | null; excluded: string | null; cancellationTerms: string | null; changeTerms: string | null;
  paymentMethods: PaymentMethod[]; paymentTerms: string | null; contactPerson: string | null; signing: string | null;
  /** D152: the hotel chosen from the Waylo catalogue; null when typed by hand (then no link). */
  hotelId?: string | null;
}
export interface Institution { title: string | null; taxOffice: string | null; taxNumber: string | null; phone: string | null }
export interface AgeGroups {
  infants: number | null; kids3to6: number | null; kids7to12: number | null; kids13to17: number | null; seniors: number | null;
  girls: number | null; boys: number | null; leaders: number | null;
}
export interface GroupMessage { id: string; authorRole: 'CUSTOMER' | 'OPERATIONS'; kind: MessageKind; body: string; offerId: string | null; offerVersion: number | null; createdAt: string }

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = { HAVALE: 'Havale ya da EFT', KART: 'Kredi kartı', VADE: 'Vadeli ödeme', KAPORA: 'Kapora ve kalan ödeme' };
export const PAYMENT_METHODS = Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[];
export const TO_BE_DECIDED = 'Belirlenecek';
export const MESSAGE_KIND_LABEL: Record<MessageKind, string> = {
  QUESTION: 'Soru', CHANGE: 'Değişiklik isteği', ANSWER: 'Yanıt', OPS_QUESTION: 'Teyit istenen',
};
export const PASSENGER_LIST_WHEN = 'Teklifi kabul ettikten sonra katılımcı listesini bu sayfadan yüklersiniz. Listeyi siz ve Waylo operasyon ekibi görür.';
export const OFFER_BINDING_NOTE = 'Teklifi kabul etmek bu teklif sürümünü seçtiğinizi kaydeder. Ödeme alınmaz, bağlayıcı olan imzalanan sözleşmedir.';
export const ASK_HINT = 'Sorunuz ya da değişiklik isteğiniz operasyon ekibine gider. Yanıt ya da yeni teklif sürümü bu sayfaya gelir ve e-posta ile haber veririz.';

/**
 * Ready sentences of the operations form (COMPANY-CUSTOMERS-CONTRACT 1.2). They only describe the process, the employee
 * changes them; no promise is made here.
 */
export const OFFER_DEFAULT_TEXTS = {
  cancellationTerms: 'İptal koşulları otel ve ulaşım firmasının koşullarına göre sözleşmede yazılır. Kesin tarihleri ve tutarları sözleşmeden önce size yazılı bildiririz.',
  changeTerms: 'Kişi sayısı ve isim değişikliklerini sözleşmede yazan son tarihe kadar bildirebilirsiniz. Fiyat farkı olursa önce size yazarız.',
  paymentTerms: 'Ödeme şekli ve vade sözleşmede kesinleşir.',
  signing: 'Sözleşmeyi teklifi kabul etmenizden sonra e-posta ile göndeririz. Kurumunuz adına imza yetkilisi imzalar.',
};

export const AGE_GROUP_LABEL: Record<keyof AgeGroups, string> = {
  infants: '0-2 yaş', kids3to6: '3-6 yaş', kids7to12: '7-12 yaş', kids13to17: '13-17 yaş', seniors: '65 yaş ve üstü',
  girls: 'Kız', boys: 'Erkek', leaders: 'Öğretmen ya da grup lideri',
};

type TFn = (text: string, values?: Record<string, string | number>) => string;
const fill: TFn = (s, v) => s.replace(/\{(\w+)\}/g, (m, k: string) => (v && k in v ? String(v[k]) : m));

/** "0-2 yaş: 3, 13-17 yaş: 40, kız 22, erkek 22, öğretmen 4"; empty for old requests. */
export function ageGroupsText(g: AgeGroups | null | undefined, t: TFn = fill): string {
  if (!g) return '';
  return (Object.keys(AGE_GROUP_LABEL) as (keyof AgeGroups)[])
    .filter(k => g[k] != null && (g[k] as number) > 0)
    .map(k => `${t(AGE_GROUP_LABEL[k])}: ${g[k]}`).join(', ');
}

/** The identity of the institution as label and value (only what was given). */
export function institutionLines(i: Institution | null | undefined): { label: string; value: string }[] {
  if (!i) return [];
  return [
    { label: 'Unvan', value: i.title ?? '' }, { label: 'Vergi dairesi', value: i.taxOffice ?? '' },
    { label: 'Vergi numarası', value: i.taxNumber ?? '' }, { label: 'Telefon', value: i.phone ?? '' },
  ].filter(l => l.value.trim() !== '');
}

const SELLER_KEYS = ['unvan', 'adres', 'vergiDairesi', 'vergiNo', 'mersis', 'acenteBelgeNo', 'telefon', 'eposta', 'kep'];

/** The seller (Waylo's company) from LEGAL_COMPANY: only known values, never a placeholder, never invented. */
export function sellerLines(company: Company, labels: Company): { label: string; value: string }[] {
  return SELLER_KEYS.map(k => ({ label: labels[k] ?? k, value: (company[k] ?? '').trim() })).filter(l => l.value !== '');
}

/** Operations warning: the values a purchasing file needs that the company did not give yet. */
export function missingSellerLabels(company: Company, labels: Company): string[] {
  return ['unvan', 'vergiDairesi', 'vergiNo', 'adres'].filter(k => !(company[k] ?? '').trim()).map(k => labels[k] ?? k);
}

const toK = (s: string): number | null => {
  let v = s.trim().replace(/\s/g, '');
  if (!v) return null;
  if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  const [l, k = ''] = v.split('.');
  return Number(l) * 100 + Number((k + '00').slice(0, 2));
};
const rateOf = (s: string): number | null => {
  const v = s.trim().replace(',', '.');
  if (v === '') return 0;
  return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : null;
};
/** HALF_UP of a non-negative kuruş value. */
const halfUp = (x: number) => Math.floor(x + 0.5 + 1e-9);

export interface SumsLineDraft { quantity: string; unitPrice: string; vatRate: string; accommodationTaxRate?: string }

/**
 * Same rule as crm-service GroupOfferSums, in kuruş: B = amount / (1 + VAT + accommodation tax), each tax = B x rate
 * HALF_UP, base = amount - taxes. null while a line is not complete.
 */
export function offerSumsPreview(lines: SumsLineDraft[], people: number): OfferSums | null {
  const byRate = new Map<number, { base: number; amount: number }>();
  let base = 0, vatTotal = 0, acc = 0, total = 0;
  for (const l of lines) {
    const q = /^\d+$/.test(l.quantity.trim()) ? Number(l.quantity.trim()) : NaN;
    const u = toK(l.unitPrice);
    const vr = rateOf(l.vatRate);
    const ar = rateOf(l.accommodationTaxRate ?? '');
    if (!Number.isFinite(q) || q < 1 || u === null || vr === null || ar === null) return null;
    const amount = q * u;
    const b = amount / (1 + vr / 100 + ar / 100);
    const vat = halfUp((b * vr) / 100);
    const tax = halfUp((b * ar) / 100);
    const lineBase = amount - vat - tax;
    const slot = byRate.get(vr) ?? { base: 0, amount: 0 };
    slot.base += lineBase; slot.amount += vat;
    byRate.set(vr, slot);
    base += lineBase; vatTotal += vat; acc += tax; total += amount;
  }
  const vat = [...byRate.entries()].sort((a, b) => a[0] - b[0]).map(([rate, s]) => ({ rate, base: s.base / 100, amount: s.amount / 100 }));
  return { base: base / 100, vat, vatTotal: vatTotal / 100, accommodationTax: acc / 100, total: total / 100, people, perPerson: people > 0 ? halfUp(total / people) / 100 : null };
}

export interface OfferDetailsDraft {
  hotelName: string; hotelStars: string; transportCompany: string; programme: string; included: string; excluded: string;
  cancellationTerms: string; changeTerms: string; paymentMethods: PaymentMethod[]; paymentTerms: string; contactPerson: string; signing: string;
  /** D152: id of the catalogue hotel; cleared as soon as the name is typed by hand. */
  hotelId: string;
}

export const EMPTY_OFFER_DETAILS: OfferDetailsDraft = {
  hotelName: '', hotelStars: '', transportCompany: '', programme: '', included: '', excluded: '',
  cancellationTerms: OFFER_DEFAULT_TEXTS.cancellationTerms, changeTerms: OFFER_DEFAULT_TEXTS.changeTerms, paymentMethods: [],
  paymentTerms: OFFER_DEFAULT_TEXTS.paymentTerms, contactPerson: '', signing: OFFER_DEFAULT_TEXTS.signing, hotelId: '',
};

/** The details body of the offer or the first error (the server's texts). */
export function validateOfferDetails(d: OfferDetailsDraft): { body: Record<string, unknown> | null; error: string | null } {
  const stars = d.hotelStars.trim() === '' ? null : Number(d.hotelStars.trim());
  if (stars !== null && (!Number.isInteger(stars) || stars < 1 || stars > 5)) return { body: null, error: 'Yıldız 1 ile 5 arasında olmalı ya da boş kalmalı.' };
  const one = (s: string, max: number) => { const v = s.trim().replace(/[ \t]+/g, ' '); return v === '' ? null : v.length < 2 || v.length > max ? undefined : v; };
  const block = (s: string, max: number) => { const v = s.trim(); return v === '' ? null : v.length > max ? undefined : v; };
  const hotelName = one(d.hotelName, 150);
  if (hotelName === undefined) return { body: null, error: 'Otel adı 2 ile 150 karakter olmalı.' };
  const transportCompany = one(d.transportCompany, 150);
  if (transportCompany === undefined) return { body: null, error: 'Ulaşım firması 2 ile 150 karakter olmalı.' };
  const contactPerson = one(d.contactPerson, 200);
  if (contactPerson === undefined) return { body: null, error: 'İletişim kişisi 2 ile 200 karakter olmalı.' };
  const blocks: [keyof OfferDetailsDraft, number, string][] = [
    ['programme', 4000, 'Program en fazla 4000 karakter olabilir.'], ['included', 2000, 'Fiyata dahil olanlar en fazla 2000 karakter olabilir.'],
    ['excluded', 2000, 'Fiyata dahil olmayanlar en fazla 2000 karakter olabilir.'], ['cancellationTerms', 2000, 'İptal koşulları en fazla 2000 karakter olabilir.'],
    ['changeTerms', 2000, 'Değişiklik koşulları en fazla 2000 karakter olabilir.'], ['paymentTerms', 1000, 'Ödeme vadesi en fazla 1000 karakter olabilir.'],
    ['signing', 1000, 'Sözleşme ve imza en fazla 1000 karakter olabilir.'],
  ];
  const out: Record<string, unknown> = {
    hotelName, hotelStars: stars, transportCompany, contactPerson, paymentMethods: d.paymentMethods,
    hotelId: hotelName && /^[0-9a-f-]{36}$/i.test(d.hotelId ?? '') ? d.hotelId : null,
  };
  for (const [k, max, msg] of blocks) {
    const v = block(d[k] as string, max);
    if (v === undefined) return { body: null, error: msg };
    out[k] = v;
  }
  return { body: out, error: null };
}

export interface InstitutionDraft { title: string; taxOffice: string; taxNumber: string; phone: string }
export interface AgeGroupsDraft { infants: string; kids3to6: string; kids7to12: string; kids13to17: string; seniors: string; girls: string; boys: string; leaders: string }
export const EMPTY_INSTITUTION: InstitutionDraft = { title: '', taxOffice: '', taxNumber: '', phone: '' };
export const EMPTY_AGE_GROUPS: AgeGroupsDraft = { infants: '', kids3to6: '', kids7to12: '', kids13to17: '', seniors: '', girls: '', boys: '', leaders: '' };

/** Optional institution: null when empty; field errors keyed "institution.x" like the server. */
export function validateInstitution(i: InstitutionDraft, validTaxNumber: (v: string) => boolean): { body: Institution | null; errors: Record<string, string> } {
  const e: Record<string, string> = {};
  const title = i.title.trim().replace(/\s+/g, ' ');
  const office = i.taxOffice.trim().replace(/\s+/g, ' ');
  const taxNumber = i.taxNumber.replace(/\s/g, '');
  const phone = i.phone.replace(/[\s()\-.]/g, '');
  if (title && (title.length < 2 || title.length > 200)) e['institution.title'] = 'Unvanı 2 ile 200 karakter arasında yazın.';
  if (office && (office.length < 2 || office.length > 100)) e['institution.taxOffice'] = 'Vergi dairesini 2 ile 100 karakter arasında yazın.';
  if (taxNumber && !validTaxNumber(taxNumber)) {
    e['institution.taxNumber'] = 'Vergi numarası geçerli değil. Şirketler ve kurumlar 10 haneli vergi numarasını, şahıs şirketleri 11 haneli T.C. kimlik numarasını yazar.';
  }
  if (phone && !/^\+?\d{10,15}$/.test(phone)) e['institution.phone'] = 'Kurum telefon numarası geçerli değil.';
  if (!title && !office && !taxNumber && !phone) return { body: null, errors: e };
  return { body: { title: title || null, taxOffice: office || null, taxNumber: taxNumber || null, phone: phone || null }, errors: e };
}

/** Counts per age group: null when all are empty; errors keyed "ageGroups.x". */
export function validateAgeGroups(g: AgeGroupsDraft, adults: number | null): { body: AgeGroups | null; errors: Record<string, string>; children: number; seniors: number } {
  const e: Record<string, string> = {};
  const out: Record<string, number | null> = {};
  let any = false;
  for (const k of Object.keys(EMPTY_AGE_GROUPS) as (keyof AgeGroupsDraft)[]) {
    const s = g[k].trim();
    if (s === '') { out[k] = null; continue; }
    if (!/^\d+$/.test(s) || Number(s) > 2000) { e[`ageGroups.${k}`] = 'Her sayı 0 ile 2000 arasında olmalı.'; out[k] = null; continue; }
    out[k] = Number(s);
    any = true;
  }
  const n = (k: string) => out[k] ?? 0;
  const children = n('infants') + n('kids3to6') + n('kids7to12') + n('kids13to17');
  const seniors = n('seniors');
  const everybody = (adults ?? 0) + children + seniors;
  if (n('girls') + n('boys') > everybody) e['ageGroups.girls'] = 'Kız ve erkek sayısının toplamı grup sayısını aşamaz.';
  if (adults !== null && n('leaders') > adults + seniors) e['ageGroups.leaders'] = 'Öğretmen ya da grup lideri sayısı yetişkin sayısını aşamaz.';
  return { body: any ? (out as unknown as AgeGroups) : null, errors: e, children, seniors };
}

export const groupOfferPaths = {
  message: (id: string) => `/api/me/group-requests/${encodeURIComponent(id)}/messages`,
  adminMessage: (id: string) => `/api/admin/group-requests/${encodeURIComponent(id)}/messages`,
};

/** D152 (1): the customer page of a catalogue hotel; null for a typed one. */
export function offerHotelPath(d: Pick<OfferDetails, 'hotelId'> | null | undefined): string | null {
  return d?.hotelId ? `/hotels/${encodeURIComponent(d.hotelId)}` : null;
}

/** D152 (1): a published hotel of the public search, with today's cheapest public price of the stay when dated. */
export interface CatalogueHotel {
  id: string; name: string; city: string; starRating: number;
  cheapestOffer?: { totalAmount: number; currency: string; nights: number; roomTypeName?: string | null } | null;
}

/** GET /api/hotels/search, dated with the request's stay and rooms so the cheapest offer comes along. */
/** The public hotel search takes at most this party (hotel-service search limits). */
export const PUBLIC_SEARCH_MAX_ROOMS = 10;
export const PUBLIC_SEARCH_MAX_ADULTS = 20;

/** hog 01.01.2027: a group bigger than the public search (44 people) is searched by city and dates only. */
export function beyondPublicSearch(rooms: number, adults: number): boolean {
  return Math.max(1, rooms) > PUBLIC_SEARCH_MAX_ROOMS || Math.max(Math.max(1, rooms), adults) > PUBLIC_SEARCH_MAX_ADULTS;
}

export const GROUP_SIZE_PRICE_NOTE = 'Bu grup büyüklüğü için sitede fiyat yok (sitede en fazla 10 oda ve 20 yetişkin aranabilir). Oda sayısını ve fiyatı otelle konuşun.';

export function catalogueSearchPath(city: string, checkIn: string, checkOut: string, rooms: number, adults: number): string {
  const p = new URLSearchParams({ city: city.trim().slice(0, 80) });
  if (/^\d{4}-\d{2}-\d{2}$/.test(checkIn) && /^\d{4}-\d{2}-\d{2}$/.test(checkOut) && checkOut > checkIn) {
    p.set('checkIn', checkIn); p.set('checkOut', checkOut);
    if (!beyondPublicSearch(rooms, adults)) {
      p.set('rooms', String(Math.max(1, rooms))); p.set('adults', String(Math.max(Math.max(1, rooms), adults)));
    }
  }
  return `/api/hotels/search?${p.toString()}`;
}

/** Name filter of the operations picker (Turkish case folding). */
export function filterCatalogue(hotels: CatalogueHotel[], name: string): CatalogueHotel[] {
  const q = name.trim().toLocaleLowerCase('tr-TR');
  return q ? hotels.filter(h => h.name.toLocaleLowerCase('tr-TR').includes(q)) : hotels;
}

/** The picked hotel fills name and stars and keeps its id. */
export function pickHotel(d: OfferDetailsDraft, h: CatalogueHotel): OfferDetailsDraft {
  return { ...d, hotelName: h.name.slice(0, 150), hotelStars: h.starRating >= 1 && h.starRating <= 5 ? String(h.starRating) : '', hotelId: h.id };
}

/**
 * D152 (2): "30 gün öncesine kadar" style days in a ready or typed sentence, counted back from the departure day. A
 * written date (dd.mm.yyyy) counts as itself. null when the sentence names no day.
 */
export function termDay(text: string | null | undefined, startDate: string): string | null {
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
  const date = /\b(\d{2})\.(\d{2})\.(\d{4})\b/.exec(text);
  if (date) return `${date[3]}-${date[2]}-${date[1]}`;
  const days = /(\d{1,3})\s*gün\s+önce(?:sine|ye)?\s+kadar/i.exec(text);
  if (!days) return null;
  const [y, m, dd] = startDate.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, dd - Number(days[1])));
  return d.toISOString().slice(0, 10);
}

const dmy = (iso: string) => iso.split('-').reverse().join('.');

/**
 * D152 (2): operations warnings next to the fields. Free cancellation already over or ending before the offer's validity
 * day; the deposit day already over or after the free cancellation day. Keys: cancellationTerms, paymentTerms.
 */
export function termDateWarnings(d: Pick<OfferDetailsDraft, 'cancellationTerms' | 'paymentTerms'>, startDate: string, validUntil: string, today: string): Record<string, string> {
  const out: Record<string, string> = {};
  const cancel = termDay(d.cancellationTerms, startDate);
  const deposit = termDay(d.paymentTerms, startDate);
  if (cancel && cancel < today) out.cancellationTerms = `Ücretsiz iptal günü ${dmy(cancel)} geçti. Cümleyi değiştirin ya da bilerek böyle bıraktığınızı onaylayın.`;
  else if (cancel && /^\d{4}-\d{2}-\d{2}$/.test(validUntil) && cancel < validUntil) {
    out.cancellationTerms = `Ücretsiz iptal ${dmy(cancel)} günü bitiyor, teklif ise ${dmy(validUntil)} gününe kadar geçerli. Müşteri geç kabul ederse ücretsiz iptal kalmaz. Cümleyi değiştirin ya da onaylayın.`;
  }
  if (deposit && deposit < today) out.paymentTerms = `Kapora günü ${dmy(deposit)} geçti. Cümleyi değiştirin ya da onaylayın.`;
  else if (deposit && cancel && deposit > cancel) {
    out.paymentTerms = `Kapora günü ${dmy(deposit)}, ücretsiz iptal gününden (${dmy(cancel)}) sonra. Müşteri kaporayı ödediğinde ücretsiz iptal bitmiş olur. Cümleyi değiştirin ya da onaylayın.`;
  }
  return out;
}

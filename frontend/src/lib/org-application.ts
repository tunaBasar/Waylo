/**
 * Business application (PARTNER-ONBOARDING-CONTRACT 2 and 4): auth-service application API plus the pure rules of the
 * /isletme/basvuru wizard (steps per business type, validation, document lists, resume, banners).
 * Kept free of React so the rules are unit tested directly.
 */
import { api } from './api';
import type { BusinessType, LegalType, Membership, Organization } from './partner';

export const PHONE_PATTERN = /^\+?[0-9 ()-]{10,20}$/;

export type WizardStep = 'type' | 'company' | 'facility' | 'documents' | 'summary';

export const STEP_LABEL: Record<WizardStep, string> = {
  type: 'İşletme türü',
  company: 'Firma ve yetkili',
  facility: 'Tesis',
  documents: 'Belgeler',
  summary: 'Özet ve gönder',
};

export const STEP_HINT: Record<WizardStep, string> = {
  type: 'Otel, araç, otobüs veya tur',
  company: 'Unvan ve başvuruyu yapan kişi',
  facility: 'İlk oteliniz',
  documents: 'Türüne göre değişir',
  summary: 'Kontrol et ve başvuruyu gönder',
};

/** Steps of a business type in order; only hotels add the facility step. */
export function stepsFor(type: BusinessType | null): WizardStep[] {
  return type === 'HOTEL'
    ? ['type', 'company', 'facility', 'documents', 'summary']
    : ['type', 'company', 'documents', 'summary'];
}

/**
 * y8: the counter the user reads. Before a type is chosen the number of steps is not known (a hotel has 5, the others 4):
 * "Adım 1" without a total, so it never jumps from "1 / 4" to "2 / 5".
 */
export function stepCounterText(type: BusinessType | null, current: WizardStep): string {
  const steps = stepsFor(type);
  const i = Math.max(steps.indexOf(current), 0) + 1;
  return type ? `Adım ${i} / ${steps.length}` : `Adım ${i}`;
}

export function nextStep(type: BusinessType | null, current: WizardStep): WizardStep {
  const steps = stepsFor(type);
  return steps[Math.min(steps.indexOf(current) + 1, steps.length - 1)];
}

export function previousStep(type: BusinessType | null, current: WizardStep): WizardStep {
  const steps = stepsFor(type);
  return steps[Math.max(steps.indexOf(current) - 1, 0)];
}

export const BUSINESS_TYPE_LABEL: Record<BusinessType, string> = {
  HOTEL: 'Otel',
  CAR_RENTAL: 'Araç kiralama',
  BUS: 'Otobüs firması',
  TRAVEL_AGENCY: 'Seyahat acentesi',
};

export const LEGAL_TYPE_LABEL: Record<LegalType, string> = {
  COMPANY: 'Şirket',
  INDIVIDUAL: 'Şahıs',
};

// ---- documents the wizard asks for ----

export type WizardDocType =
  | 'TAX_CERTIFICATE' | 'TOURISM_CERTIFICATE'
  | 'RENTAL_AUTHORIZATION' | 'IDENTITY_DOCUMENT' | 'TRANSPORT_AUTHORIZATION' | 'TURSAB_CERTIFICATE';

export const WIZARD_DOC_LABEL: Record<WizardDocType, string> = {
  TAX_CERTIFICATE: 'Vergi levhası',
  TOURISM_CERTIFICATE: 'Turizm işletmesi belgesi (Kültür ve Turizm Bakanlığı)',
  RENTAL_AUTHORIZATION: 'Araç kiralama yetki belgesi',
  IDENTITY_DOCUMENT: 'Kimlik belgesi',
  TRANSPORT_AUTHORIZATION: 'Yetki belgesi (D1)',
  TURSAB_CERTIFICATE: 'TÜRSAB belgesi',
};

export interface WizardDocDef {
  type: WizardDocType;
  label: string;
  /** Car and bus documents carry an end date except the tax certificate; hotel documents have an optional one. */
  needsDate: boolean;
}

/** Organization-level documents of car and bus applications (hotels use the hotel document status endpoint). */
export function wizardDocDefs(type: BusinessType, legalType: LegalType): WizardDocDef[] {
  const def = (t: WizardDocType, needsDate: boolean): WizardDocDef => ({ type: t, label: WIZARD_DOC_LABEL[t], needsDate });
  if (type === 'CAR_RENTAL') {
    return legalType === 'INDIVIDUAL'
      ? [def('IDENTITY_DOCUMENT', true)]
      : [def('RENTAL_AUTHORIZATION', true), def('TAX_CERTIFICATE', false)];
  }
  if (type === 'BUS') return [def('TRANSPORT_AUTHORIZATION', true), def('TAX_CERTIFICATE', false)];
  if (type === 'TRAVEL_AGENCY') return [def('TURSAB_CERTIFICATE', false), def('TAX_CERTIFICATE', false)];
  return [def('TAX_CERTIFICATE', false)];
}

export type DocState = 'MISSING' | 'PENDING' | 'APPROVED' | 'REJECTED';

export const DOC_STATE_LABEL: Record<DocState, string> = {
  MISSING: 'Yüklenmedi',
  PENDING: 'İncelemede',
  APPROVED: 'Onaylandı',
  REJECTED: 'Reddedildi',
};

export const DOC_STATE_TONE: Record<DocState, 'success' | 'warning' | 'error' | 'neutral'> = {
  MISSING: 'neutral',
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
};

/** State of one organization-level document type from the vertical's document list (vehicle and bus rows are ignored). */
export function docStateOf(
  type: string,
  docs: { type: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; rejectReason: string | null; vehicleId?: string | null; busId?: string | null }[],
): { state: DocState; rejectReason: string | null } {
  const rows = docs.filter(d => d.type === type && !d.vehicleId && !d.busId);
  if (rows.some(d => d.status === 'APPROVED')) return { state: 'APPROVED', rejectReason: null };
  if (rows.some(d => d.status === 'PENDING')) return { state: 'PENDING', rejectReason: null };
  const rejected = rows.find(d => d.status === 'REJECTED');
  return rejected ? { state: 'REJECTED', rejectReason: rejected.rejectReason } : { state: 'MISSING', rejectReason: null };
}

/** A document counts as done for the wizard once it is uploaded and not rejected (the admin decides later). */
export function documentsUploaded(states: string[]): boolean {
  return states.length > 0 && states.every(s => s === 'PENDING' || s === 'APPROVED');
}

// ---- forms ----

export interface CompanyForm {
  name: string;
  legalType: LegalType;
  contactName: string;
  contactTitle: string;
  contactPhone: string;
}

export type CompanyErrors = Partial<Record<keyof CompanyForm, string>>;

export const EMPTY_COMPANY: CompanyForm = { name: '', legalType: 'COMPANY', contactName: '', contactTitle: '', contactPhone: '' };

export function validateCompany(form: CompanyForm, type: BusinessType | null): CompanyErrors {
  const errors: CompanyErrors = {};
  const name = form.name.trim();
  if (!name) errors.name = 'Unvanı yazın.';
  else if (name.length > 255) errors.name = 'Unvan en fazla 255 karakter olabilir.';
  if (type === 'BUS' && form.legalType !== 'COMPANY') errors.legalType = 'Otobüs firmaları şirket olmalıdır.';
  if (type === 'TRAVEL_AGENCY' && form.legalType !== 'COMPANY') errors.legalType = 'Seyahat acenteleri şirket olarak başvurur.';
  const contact = form.contactName.trim();
  if (!contact) errors.contactName = 'Yetkilinin adını ve soyadını yazın.';
  else if (contact.length > 120) errors.contactName = 'En fazla 120 karakter olabilir.';
  const title = form.contactTitle.trim();
  if (!title) errors.contactTitle = 'Yetkilinin görevini yazın.';
  else if (title.length > 80) errors.contactTitle = 'En fazla 80 karakter olabilir.';
  if (!PHONE_PATTERN.test(form.contactPhone.trim())) errors.contactPhone = 'Geçerli bir telefon numarası yazın, örneğin +90 532 000 00 00.';
  return errors;
}

export interface FacilityForm { name: string; city: string; address: string; starRating: number }

export type FacilityErrors = Partial<Record<keyof FacilityForm, string>>;

export const EMPTY_FACILITY: FacilityForm = { name: '', city: '', address: '', starRating: 0 };

/** D137 item 6: 0 = no star rating (pension, boutique house); customers then see no stars. */
export const STAR_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Yıldızı yok (pansiyon, butik ev)' },
  ...[1, 2, 3, 4, 5].map(s => ({ value: s, label: `${s} yıldız` })),
];

export function validateFacility(form: FacilityForm): FacilityErrors {
  const errors: FacilityErrors = {};
  if (!form.name.trim()) errors.name = 'Tesis adını yazın.';
  if (!form.city.trim()) errors.city = 'İli yazın.';
  if (!form.address.trim()) errors.address = 'Adresi yazın.';
  if (!Number.isInteger(form.starRating) || form.starRating < 0 || form.starRating > 5) errors.starRating = 'Yıldızı seçin ya da "Yıldızı yok" deyin.';
  return errors;
}

// ---- resume ----

export function isOwnerOf(m: Pick<Membership, 'roles'>): boolean {
  return m.roles.some(r => r.role === 'ORGANIZATION_OWNER' && r.scopeType === 'ORGANIZATION');
}

export function isContactComplete(m: Pick<Membership, 'contactName' | 'contactTitle' | 'contactPhone'>): boolean {
  return !!m.contactName?.trim() && !!m.contactTitle?.trim() && !!m.contactPhone?.trim();
}

export type ApplicationView =
  | { kind: 'new' }
  | { kind: 'draft'; membership: Membership }
  | { kind: 'submitted'; membership: Membership }
  | { kind: 'active'; membership: Membership };

/**
 * What the wizard shows for the caller's memberships: the first owned PENDING organization without submittedAt
 * (resume it), else a submitted one ("Başvurun inceleniyor"), else an ACTIVE one (link to /partner), else a fresh start.
 */
export function applicationView(memberships: Membership[]): ApplicationView {
  const owned = memberships.filter(m => m.status === 'ACTIVE' && isOwnerOf(m));
  const draft = owned.find(m => m.organizationStatus === 'PENDING' && !m.submittedAt);
  if (draft) return { kind: 'draft', membership: draft };
  const submitted = owned.find(m => m.organizationStatus === 'PENDING' && !!m.submittedAt);
  if (submitted) return { kind: 'submitted', membership: submitted };
  const active = owned.find(m => m.organizationStatus === 'ACTIVE');
  return active ? { kind: 'active', membership: active } : { kind: 'new' };
}

/** First incomplete step of a draft application. */
export function resumeStep(
  m: Pick<Membership, 'organizationBusinessType' | 'contactName' | 'contactTitle' | 'contactPhone'>,
  progress: { hotelCount: number; documentStates: string[] },
): WizardStep {
  if (!isContactComplete(m)) return 'company';
  if (m.organizationBusinessType === 'HOTEL' && progress.hotelCount === 0) return 'facility';
  if (!documentsUploaded(progress.documentStates)) return 'documents';
  return 'summary';
}

// ---- banners and dates ----

/** dd.MM.yyyy in Istanbul time. */
export function formatSubmittedDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Istanbul' });
}

/** dd.MM.yyyy HH:mm in Istanbul time (admin list). */
export function formatSubmittedDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = formatSubmittedDate(iso);
  const time = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Istanbul' });
  return `${date} ${time}`;
}

export const WIZARD_PATH = '/isletme/basvuru';

/**
 * Banner for the signed-in owner's organization: PENDING (draft, returned with a reason, submitted) or SUSPENDED with
 * the admin's reason (PERSONA-FIXES-CONTRACT 5.2); null for every other state. statusReason comes from
 * GET /api/me/memberships.
 */
export function applicationBanner(m: Pick<Membership, 'organizationStatus' | 'submittedAt'> & { statusReason?: string | null }, waiting = 0):
  { tone: 'warning' | 'neutral'; text: string; href: string | null; action: string | null } | null {
  const reason = m.statusReason?.trim() || null;
  if (m.organizationStatus === 'SUSPENDED') {
    return { tone: 'warning', text: reason ? `İşletmeniz askıya alındı: ${reason}` : 'İşletmeniz askıya alındı.', href: null, action: null };
  }
  if (m.organizationStatus !== 'PENDING') return null;
  if (!m.submittedAt && reason) {
    return { tone: 'warning', text: `Başvurunuz geri çevrildi: ${reason}. Düzeltip yeniden gönderebilirsiniz.`, href: WIZARD_PATH, action: 'Başvuruyu düzeltin' };
  }
  if (!m.submittedAt) return { tone: 'warning', text: 'İşletme başvurunuz henüz gönderilmedi.', href: WIZARD_PATH, action: 'Başvurunuzu tamamlayın' };
  // feedback 2027-01-01 s3/s4: a rejected document or tour waits for the partner, "inceleniyor" would make him wait for nothing
  if (waiting > 0) return { tone: 'warning', text: 'Başvurunuz için sizden bekleniyor: reddedilen bir belge veya geri gönderilen bir kayıt var.', href: '/partner', action: 'Ne bekleniyor?' };
  return { tone: 'neutral', text: `Başvurunuz inceleniyor, gönderildi ${formatSubmittedDate(m.submittedAt)}`, href: WRITE_TO_WAYLO_PATH, action: WRITE_TO_WAYLO_ACTION };
}

/** PERSONA-FIXES 11.3: the partner support page, where an applicant writes to Waylo about the application. */
export const WRITE_TO_WAYLO_PATH = '/partner/support';
export const WRITE_TO_WAYLO_ACTION = "Waylo'ya yazın";

/** Admin organizations list: "Başvuru gönderildi dd.MM.yyyy HH:mm" or "Taslak". */
export function submissionLabel(submittedAt: string | null | undefined): string {
  return submittedAt ? `Başvuru gönderildi ${formatSubmittedDateTime(submittedAt)}` : 'Taslak';
}

// ---- API ----

export interface ApplicationBody {
  name: string;
  legalType: LegalType;
  contactName: string;
  contactTitle: string;
  contactPhone: string;
}

const enc = encodeURIComponent;

export const organizationApplicationApi = {
  update: (organizationId: string, body: ApplicationBody) =>
    api.put<Organization>(`/api/organizations/${enc(organizationId)}/application`, body),
  submit: (organizationId: string) =>
    api.post<Organization>(`/api/organizations/${enc(organizationId)}/application/submit`, {}),
};

/** Body for PUT/POST from a validated form (values trimmed). */
export function applicationBody(form: CompanyForm): ApplicationBody {
  return {
    name: form.name.trim(), legalType: form.legalType, contactName: form.contactName.trim(),
    contactTitle: form.contactTitle.trim(), contactPhone: form.contactPhone.trim(),
  };
}

// ---- private car listings (PERSONA-FIXES 11.5) ----

export const INDIVIDUAL_CLOSED_NOTICE =
  'Şahıs araç ilanları yasal düzenleme tamamlanana kadar satışa kapalı. Şimdi başvurursanız aracınız açılış gününe kadar müşterilere gösterilmez.';

/** The notice shows as soon as car rental and a private person are chosen and the gate is known to be closed. */
export function showIndividualClosedNotice(type: BusinessType | null, legalType: LegalType | null, individualListingsOpen: boolean | null): boolean {
  return type === 'CAR_RENTAL' && legalType === 'INDIVIDUAL' && individualListingsOpen === false;
}

export interface CarSettings { individualListingsOpen: boolean }

export const carSettingsApi = {
  get: () => api.get<CarSettings>('/api/car-settings'),
};

export interface DocumentGroup { title: string | null; documents: string[] }

/** Documents per kind of business and per legal form (landing page): one group per legal form where they differ. */
export function documentGroups(type: BusinessType): DocumentGroup[] {
  const labels = (t: BusinessType, legal: LegalType) => wizardDocDefs(t, legal).map(d => d.label);
  if (type === 'HOTEL') return [{ title: null, documents: [WIZARD_DOC_LABEL.TAX_CERTIFICATE, WIZARD_DOC_LABEL.TOURISM_CERTIFICATE] }];
  if (type === 'BUS') return [{ title: null, documents: labels('BUS', 'COMPANY') }];
  if (type === 'TRAVEL_AGENCY') return [{ title: null, documents: labels('TRAVEL_AGENCY', 'COMPANY') }];
  return [
    { title: LEGAL_TYPE_LABEL.COMPANY, documents: labels('CAR_RENTAL', 'COMPANY') },
    { title: `${LEGAL_TYPE_LABEL.INDIVIDUAL} (gerçek kişi)`, documents: labels('CAR_RENTAL', 'INDIVIDUAL') },
  ];
}

// ---- landing page content ----

export interface BusinessTypeInfo {
  type: BusinessType;
  title: string;
  blurb: string;
  /** What the business adds after approval. */
  lists: string[];
  documents: string[];
}

export const BUSINESS_TYPE_INFO: BusinessTypeInfo[] = [
  {
    type: 'HOTEL', title: 'Otel',
    blurb: 'Odalarınızı, fiyat seçeneklerinizi ve müsaitliğinizi siz yönetirsiniz. Oteliniz, Waylo ekibi inceleyip onayladıktan sonra yayına girer.',
    lists: ['Oda tipi', 'Fiyat seçeneği', 'Müsaitlik ve fiyat', 'Siteye koy'],
    documents: [WIZARD_DOC_LABEL.TAX_CERTIFICATE, WIZARD_DOC_LABEL.TOURISM_CERTIFICATE],
  },
  {
    type: 'CAR_RENTAL', title: 'Araç kiralama',
    blurb: 'Şubelerinizi ve araçlarınızı ekleyin, kiralama taleplerini panelden yönetin.',
    lists: ['Şube', 'Araç', 'Fiyat'],
    documents: [WIZARD_DOC_LABEL.RENTAL_AUTHORIZATION, WIZARD_DOC_LABEL.TAX_CERTIFICATE, `${WIZARD_DOC_LABEL.IDENTITY_DOCUMENT} (şahıs için)`],
  },
  {
    type: 'BUS', title: 'Otobüs firması',
    blurb: 'Otobüslerinizi ve seferlerinizi girin, yolcular koltuğunu kendisi seçsin.',
    lists: ['Otobüs', 'Sefer'],
    documents: [WIZARD_DOC_LABEL.TRANSPORT_AUTHORIZATION, WIZARD_DOC_LABEL.TAX_CERTIFICATE],
  },
  {
    type: 'TRAVEL_AGENCY', title: 'Seyahat acentesi',
    blurb: 'Paket turlarınızı, programını ve kalkış tarihlerini girin. Turunuz, Waylo ekibi inceleyip onayladıktan sonra yayına girer.',
    lists: ['Tur', 'Kalkış tarihi', 'Katılımcı listesi'],
    documents: [WIZARD_DOC_LABEL.TURSAB_CERTIFICATE, WIZARD_DOC_LABEL.TAX_CERTIFICATE],
  },
];

export const APPROVAL_SEQUENCE: { title: string; text: string }[] = [
  { title: 'Başvuru', text: 'İşletme türünü seçin, firma ve yetkili bilgilerini girin. Otel için ilk tesisinizi de eklersiniz.' },
  { title: 'Belgeler', text: 'Türüne göre istenen belgeleri PDF veya fotoğraf olarak yükleyin.' },
  { title: 'Waylo incelemesi', text: 'Waylo ekibi işletmenizi ve belgelerinizi inceler. Sonuç size e-posta ile de bildirilir. Eksik veya reddedilen belgenin sebebini işletme panelinde görürsünüz.' },
  { title: 'Satışa açılış', text: 'İlanlarınızı panelde eklersiniz. Otel için oda tipi, fiyat ve müsaitliği onay beklerken de girebilirsiniz, siteye koymak için açıklama, en az 3 fotoğraf ve onay gerekir. Diğerleri: araç için şube, araç ve fiyat, otobüs için otobüs ve sefer, acente için tur ve kalkış tarihi.' },
];

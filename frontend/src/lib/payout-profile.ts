import { api } from './api';
import type { BankAccountStatus, LegalType } from './partner';

/** IYZICO-CONTRACT 2 ("Ödeme alma bilgileri"), 4.2 and 5. Field names as in the contract and iyzico-arka's DTOs. */

export type LegalForm = 'PERSONAL' | 'PRIVATE_COMPANY' | 'LIMITED_OR_JOINT_STOCK_COMPANY';
export type PayoutProfileStatus = 'DRAFT' | 'SUBMITTED' | 'ACTIVE' | 'REJECTED' | 'SYNC_FAILED';
export type WithholdingStatus = 'WITHHOLD' | 'EXEMPT';

export interface PayoutProfile {
  id: string;
  organizationId: string;
  legalForm: LegalForm;
  legalTitle: string;
  contactFirstName: string;
  contactLastName: string;
  identityLast4: string | null;
  taxOffice: string | null;
  /** The response carries only the last four digits of the VKN. */
  taxNumberLast4?: string | null;
  address: string;
  city: string;
  email: string;
  gsmNumber: string;
  withholdingStatus: WithholdingStatus;
  exemptionReason: string | null;
  exemptionDocumentId?: string | null;
  status: PayoutProfileStatus;
  rejectReason: string | null;
  lastSyncError: string | null;
  subMerchantReady: boolean;
  /** Waylo's own sub-merchant (IYZICO-CONTRACT 2.5): never withheld */
  platformOrganization?: boolean;
  bankAccount: { accountHolderName: string; ibanMasked: string; status: BankAccountStatus } | null;
  version: number;
  updatedAt: string;
}

/** PUT body: the full identity and tax numbers are only written, never read back. */
export interface PayoutProfileInput {
  legalForm: LegalForm;
  legalTitle: string;
  contactFirstName: string;
  contactLastName: string;
  identityNumber?: string;
  taxOffice?: string;
  taxNumber?: string;
  address: string;
  city: string;
  email: string;
  gsmNumber: string;
}

export const LEGAL_FORM_LABEL: Record<LegalForm, string> = {
  PERSONAL: 'Şahıs',
  PRIVATE_COMPANY: 'Şahıs şirketi',
  LIMITED_OR_JOINT_STOCK_COMPANY: 'Limited veya anonim şirket',
};

export const PROFILE_NOTE = 'Bilgiler vergi levhanızla aynı olmalıdır.';
export const PROFILE_NOTE_PERSONAL = 'Bilgiler kimliğinizle aynı olmalıdır.';

/** PERSONA-FIXES-CONTRACT 1.4: a private person checks against the ID card, a company against the tax plate. */
export function profileNote(legalForm: LegalForm | null | undefined): string {
  return legalForm === 'PERSONAL' ? PROFILE_NOTE_PERSONAL : PROFILE_NOTE;
}

/** PERSONA-FIXES-CONTRACT 1.4: the one explanation of how the money arrives. */
export const MONEY_ARRIVAL_NOTE = "Payınız iki yoldan gelir. iyzico, hizmet tamamlanınca payınızı doğrudan banka hesabınıza aktarır. iyzico'nun aktarmadığı tutar çekilebilir bakiyenizde birikir: talep ettiğinizde Waylo onaylar ve banka havalesiyle gönderir.";

export type ProfileTone = 'success' | 'warning' | 'error' | 'neutral';

/**
 * s2-3 (01.01.2027): what a saved, not submitted profile means for the owner. Without it the money still comes as
 * withdrawable balance by bank transfer (MONEY_ARRIVAL_NOTE); sent for approval, iyzico can pay the share directly.
 */
export const DRAFT_PROFILE_NOTE = 'Bilgileriniz kayıtlı, onaya gönderilmedi. Ödemeleriniz şimdi çekilebilir bakiyenizden banka havalesiyle yapılır. iyzico\'nun payınızı doğrudan hesabınıza aktarmasını istiyorsanız bilgileri onaya gönderin.';

/** Badge text and tone ("Onaya gönderilmedi", "İncelemede", "Etkin", "Reddedildi: {sebep}", "iyzico kaydı başarısız"). */
export function profileBadge(p: { status: PayoutProfileStatus; rejectReason?: string | null }): { label: string; tone: ProfileTone } {
  switch (p.status) {
    case 'DRAFT': return { label: 'Onaya gönderilmedi', tone: 'neutral' }; // s2-3: not "Taslak", payouts work without it
    case 'SUBMITTED': return { label: 'İncelemede', tone: 'warning' };
    case 'ACTIVE': return { label: 'Etkin', tone: 'success' };
    case 'REJECTED': return { label: p.rejectReason ? `Reddedildi: ${p.rejectReason}` : 'Reddedildi', tone: 'error' };
    case 'SYNC_FAILED': return { label: 'iyzico kaydı başarısız', tone: 'error' };
  }
}

/** Admin sees the provider's message: "iyzico: {mesaj}". */
export function syncErrorText(message: string | null | undefined): string | null {
  const m = (message ?? '').trim();
  return m ? `iyzico: ${m}` : null;
}

export function isTckn(v: string): boolean {
  if (!/^[1-9]\d{10}$/.test(v)) return false;
  const d = v.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  const c10 = (((odd * 7 - even) % 10) + 10) % 10;
  const c11 = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return d[9] === c10 && d[10] === c11;
}

export function isVkn(v: string): boolean {
  if (!/^\d{10}$/.test(v)) return false;
  const d = v.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const t = (d[i] + (9 - i)) % 10;
    let x = (t * 2 ** (9 - i)) % 9;
    if (t !== 0 && x === 0) x = 9;
    sum += x;
  }
  return (10 - (sum % 10)) % 10 === d[9];
}

/** E.164 with +90 as default: "0532 111 22 33" and "5321112233" become "+905321112233"; other international numbers stay. */
export function normalizeGsmE164(raw: string): string | null {
  const s = raw.replace(/[\s()\-.]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(s)) return s;
  let d = s;
  if (d.startsWith('0090')) d = d.slice(4);
  else if (d.startsWith('90') && d.length === 12) d = d.slice(2);
  else if (d.startsWith('0')) d = d.slice(1);
  return /^5\d{9}$/.test(d) ? `+90${d}` : null;
}

export interface ProfileForm {
  legalForm: LegalForm;
  legalTitle: string;
  contactFirstName: string;
  contactLastName: string;
  identityNumber: string;
  taxOffice: string;
  taxNumber: string;
  address: string;
  city: string;
  email: string;
  gsmNumber: string;
}

export type ProfileErrors = Partial<Record<keyof ProfileForm, string>>;

/**
 * Validates the form (IYZICO-CONTRACT 2.1, 2.2). `has` tells which secrets are already stored (last four shown), so a blank
 * identity or tax number field keeps them.
 */
export function validateProfile(f: ProfileForm, has: { identity: boolean; tax: boolean } = { identity: false, tax: false }): { input: PayoutProfileInput | null; errors: ProfileErrors } {
  const errors: ProfileErrors = {};
  const title = f.legalTitle.trim();
  if (title.length < 2) errors.legalTitle = f.legalForm === 'PERSONAL' ? 'Ad soyadınızı yazın.' : 'Yasal unvanı yazın.';
  if (f.contactFirstName.trim().length < 2) errors.contactFirstName = 'Yetkili adını yazın.';
  if (f.contactLastName.trim().length < 2) errors.contactLastName = 'Yetkili soyadını yazın.';
  const id = f.identityNumber.replace(/\s/g, '');
  if (id) { if (!isTckn(id)) errors.identityNumber = 'T.C. kimlik numarası geçerli değil.'; }
  else if (!has.identity) errors.identityNumber = 'Sahibin veya yetkilinin T.C. kimlik numarası gerekir.';
  const vkn = f.taxNumber.replace(/\s/g, '');
  const vknRequired = f.legalForm === 'LIMITED_OR_JOINT_STOCK_COMPANY';
  if (vkn) { if (!isVkn(vkn)) errors.taxNumber = 'Vergi numarası geçerli değil.'; }
  else if (vknRequired && !has.tax) errors.taxNumber = 'Vergi numarası gerekir.';
  if (f.legalForm !== 'PERSONAL' && f.taxOffice.trim().length < 2) errors.taxOffice = 'Vergi dairesini yazın.';
  const address = f.address.trim();
  if (address.length < 5 || address.length > 255) errors.address = 'Adres 5 ile 255 karakter arasında olmalı.';
  if (f.city.trim().length < 2) errors.city = 'İl adını yazın.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) errors.email = 'Geçerli bir e-posta adresi yazın.';
  const gsm = normalizeGsmE164(f.gsmNumber);
  if (!gsm) errors.gsmNumber = 'Geçerli bir cep telefonu yazın (5xx xxx xx xx).';
  if (Object.keys(errors).length > 0 || !gsm) return { input: null, errors };
  return {
    errors,
    input: {
      legalForm: f.legalForm,
      legalTitle: title,
      contactFirstName: f.contactFirstName.trim(),
      contactLastName: f.contactLastName.trim(),
      ...(id ? { identityNumber: id } : {}),
      ...(f.legalForm !== 'PERSONAL' ? { taxOffice: f.taxOffice.trim() } : {}),
      ...(vkn ? { taxNumber: vkn } : {}),
      address,
      city: f.city.trim(),
      email: f.email.trim(),
      gsmNumber: gsm,
    },
  };
}

/** Form prefilled from the stored profile, else from the organisation (name, legalType, contact). */
export function initialProfileForm(
  profile: PayoutProfile | null,
  org: { organizationName?: string | null; organizationLegalType?: LegalType | null; contactName?: string | null; contactPhone?: string | null } | null,
): ProfileForm {
  if (profile) {
    return {
      legalForm: profile.legalForm, legalTitle: profile.legalTitle, contactFirstName: profile.contactFirstName, contactLastName: profile.contactLastName,
      identityNumber: '', taxOffice: profile.taxOffice ?? '', taxNumber: '', address: profile.address, city: profile.city, email: profile.email, gsmNumber: profile.gsmNumber,
    };
  }
  const parts = (org?.contactName ?? '').trim().split(/\s+/).filter(Boolean);
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  const first = parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] ?? '';
  const legalForm: LegalForm = org?.organizationLegalType === 'INDIVIDUAL' ? 'PERSONAL' : 'LIMITED_OR_JOINT_STOCK_COMPANY';
  return {
    legalForm,
    legalTitle: legalForm === 'PERSONAL' ? (org?.contactName ?? '') : (org?.organizationName ?? ''),
    contactFirstName: first, contactLastName: last,
    identityNumber: '', taxOffice: '', taxNumber: '', address: '', city: '', email: '',
    gsmNumber: org?.contactPhone ? normalizeGsmE164(org.contactPhone) ?? '' : '',
  };
}

/** Owner edits and submits, owner and manager read (D75 FINANCE_READ); a draft or rejected profile can be edited and (re)submitted. */
export function canEditProfile(owner: boolean, p: PayoutProfile | null): boolean {
  return owner && (!p || p.status === 'DRAFT' || p.status === 'REJECTED' || p.status === 'ACTIVE' || p.status === 'SYNC_FAILED');
}
export function canSubmitProfile(owner: boolean, p: PayoutProfile | null): boolean {
  return owner && !!p && (p.status === 'DRAFT' || p.status === 'REJECTED');
}

/** Formal texts for payout profile save errors (D104); other codes keep the server message. */
export function payoutProfileErrorMessage(code: string | null | undefined, serverMessage: string): string {
  if (code === 'PAYOUT_EMAIL_REJECTED') return 'Bu e-posta adresi ödeme altyapısı tarafından kabul edilmiyor. Gerçek bir alan adı kullanın ve adreste + işareti olmasın.';
  return serverMessage;
}

const enc = encodeURIComponent;
export const profileApi = {
  get: (orgId: string) => api.get<PayoutProfile>(`/api/partner/organizations/${enc(orgId)}/payout-profile`),
  save: (orgId: string, body: PayoutProfileInput) => api.put<PayoutProfile>(`/api/partner/organizations/${enc(orgId)}/payout-profile`, body),
  submit: (orgId: string) => api.post<PayoutProfile>(`/api/partner/organizations/${enc(orgId)}/payout-profile/submit`, {}),
};

export const adminProfileApi = {
  list: (status: PayoutProfileStatus) => api.get<PayoutProfile[] | { items: PayoutProfile[] }>(`/api/admin/payout-profiles?status=${status}`),
  approve: (id: string) => api.post<PayoutProfile>(`/api/admin/payout-profiles/${enc(id)}/approve`, {}),
  reject: (id: string, reason: string) => api.post<PayoutProfile>(`/api/admin/payout-profiles/${enc(id)}/reject`, { reason }),
  retrySync: (id: string) => api.post<PayoutProfile>(`/api/admin/payout-profiles/${enc(id)}/retry-sync`, {}),
  queue: () => api.get<ReconciliationQueue>('/api/admin/payments/reconciliation-queue'),
};

export function profileItems(res: PayoutProfile[] | { items: PayoutProfile[] } | null | undefined): PayoutProfile[] {
  return Array.isArray(res) ? res : res?.items ?? [];
}

/** The admin review queue of payout profiles: SUBMITTED and SYNC_FAILED. One rule for the list and the "Bekleyen işler" row. */
export async function reviewPayoutProfiles(): Promise<PayoutProfile[]> {
  const [sub, failed] = await Promise.all([adminProfileApi.list('SUBMITTED'), adminProfileApi.list('SYNC_FAILED')]);
  return [...profileItems(sub.data), ...profileItems(failed.data)];
}

// ---- partner earnings split (IYZICO-CONTRACT 4.2) ----

/** "iyzico tarafından aktarılan" and "Waylo tarafından ödenecek" lines of one earnings row; none when both are 0 or unknown (TEST). */
export function settlementLines(row: { escrowState?: string | null; providerSettledAmount?: number | string | null; wayloPayableAmount?: number | string | null }): { label: string; amount: number }[] {
  const lines: { label: string; amount: number }[] = [];
  // PERSONA-FIXES-CONTRACT 1.2: a refunded item is never paid, whatever the amounts say
  if (row.escrowState === 'REFUNDED') return lines;
  const provider = Number(row.providerSettledAmount ?? 0);
  const waylo = Number(row.wayloPayableAmount ?? 0);
  if (Number.isFinite(provider) && provider > 0) lines.push({ label: 'iyzico tarafından aktarılan', amount: provider });
  if (Number.isFinite(waylo) && waylo > 0) lines.push({ label: 'Waylo tarafından ödenecek', amount: waylo });
  return lines;
}

/** PERSONA-FIXES-CONTRACT 1.2: the line under a refunded earnings row. */
export const REFUNDED_ROW_NOTE = 'Müşteriye iade edildi, size borç ya da alacak oluşmadı.';
export const REFUNDED_COMMISSION_TEXT = 'alınmadı';
/** Earnings box of refunded sales (feedback s3, item 28): it read like a loss of that amount. */
export const REFUNDED_TOTAL_LABEL = 'Müşterilere iade edilen satışlar (sizin net payınız)';
export const REFUNDED_TOTAL_NOTE = 'Bu tutar müşterilere geri ödendi, sizden kesinti yapılmadı ve size borç oluşmadı.';

/** "%8", "%12,5" from a fraction (0.08, 0.125); null when unknown. */
export function percentText(rate: number | string | null | undefined): string | null {
  if (rate == null || rate === '') return null;
  const n = Number(rate);
  if (!Number.isFinite(n) || n < 0) return null;
  const pct = Math.round(n * 10000) / 100;
  return `%${pct.toLocaleString('tr-TR', { maximumFractionDigits: 2 })}`;
}

// ---- commission rates in effect (PERSONA-FIXES-CONTRACT 1.3) ----

export interface EffectiveCommissionRate { vertical: string; rate: number | string; organizationSpecific: boolean; validFrom: string | null }

/** The earnings vertical of a partner business type. */
export const BUSINESS_VERTICAL: Record<string, string> = { HOTEL: 'HOTEL', CAR_RENTAL: 'CAR', BUS: 'BUS', TRAVEL_AGENCY: 'TOUR' };

export const commissionRateApi = {
  current: (orgId: string, verticals: string[]) =>
    api.get<EffectiveCommissionRate[]>(`/api/partner/organizations/${enc(orgId)}/commission-rates${verticals.length ? `?verticals=${verticals.map(encodeURIComponent).join(',')}` : ''}`),
};

/**
 * "Waylo komisyonu: satış tutarının %10'u. ..."; null without a rate (then nothing is shown). Only the partner's own vertical
 * counts, and inside it the rate agreed with this organization wins over the general one.
 */
export function commissionNote(rates: EffectiveCommissionRate[] | null | undefined, vertical?: string): string | null {
  const own = (rates ?? []).filter(r => !vertical || r.vertical === vertical);
  const agreed = own.filter(r => r.organizationSpecific);
  const texts = [...new Set((agreed.length ? agreed : own).map(r => percentText(r.rate)).filter((t): t is string => !!t))];
  if (texts.length === 0) return null;
  return `Waylo komisyonu: satış tutarının ${texts.map(t => `${t}'${apostropheSuffix(t)}`).join(' / ')}. Oran değişirse yalnız yeni satışlara uygulanır.`;
}

/** Turkish suffix after a percentage read aloud ("yüzde on" -> 'u', "yüzde sekiz" -> 'i'). */
function apostropheSuffix(pct: string): string {
  const digits = pct.replace(/[^0-9,]/g, '');
  const [whole, frac] = digits.split(',');
  // read by the last spoken number word ("%12,5" ends with "beş")
  const n = Number(frac || whole);
  const ones = n % 10;
  const tens = Math.floor(n / 10) % 10;
  if (n !== 0 && n % 100 === 0) return 'ü'; // yüz
  if (ones === 0) {
    if (n === 0) return 'ı'; // sıfır
    return ({ 1: 'u', 2: 'si', 3: 'u', 4: 'ı', 5: 'si', 6: 'ı', 7: 'i', 8: 'i', 9: 'ı' } as Record<number, string>)[tens] ?? 'u';
  }
  return ({ 1: 'i', 2: 'si', 3: 'ü', 4: 'ü', 5: 'i', 6: 'sı', 7: 'si', 8: 'i', 9: 'u' } as Record<number, string>)[ones];
}

// ---- admin reconciliation queue (IYZICO-CONTRACT 5) ----

export interface QueueIntent { intentId: string; orderId: string; amount?: number | null; currency?: string | null; providerFee?: number | null; createdAt?: string | null }
export interface QueueReview { id: string; intentId?: string | null; orderId?: string | null; status?: string | null; detail?: string | null; createdAt?: string | null }
export interface QueueRefund { orderItemId: string; orderId?: string | null; amount?: number | null; currency?: string | null; detail?: string | null; createdAt?: string | null }
export interface ReconciliationQueue {
  processingIntents: QueueIntent[];
  manualReviews: QueueReview[];
  refundNeedsAdmin: QueueRefund[];
}

export const QUEUE_REFUND_NOTE = 'İade iyzico panelinden yapılmalı';

export function queueTotal(q: ReconciliationQueue | null | undefined): number {
  return q ? (q.processingIntents?.length ?? 0) + (q.manualReviews?.length ?? 0) + (q.refundNeedsAdmin?.length ?? 0) : 0;
}

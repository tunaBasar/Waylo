import { api } from './api';
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
// Strips a context note ("Açık||talep durumu"), as interpolate in i18n.ts does.
const trT: TFn = (raw, v) => { const s = raw.split('||')[0]; return v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s; };

export type SupportStatus = 'OPEN' | 'ANSWERED' | 'CLOSED';
export type SupportRole = 'CUSTOMER' | 'PARTNER' | 'ADMIN';

/** Topic of a case without an order (PERSONA-FIXES 11.1). */
export type SupportTopic = 'GENERAL' | 'BEFORE_ORDER' | 'ACCESSIBILITY' | 'BUSINESS' | 'PERSONAL_DATA' | 'DATE_CHANGE';

const topicLabels = (t: TFn): Record<SupportTopic, string> => ({
  GENERAL: t('Genel soru'),
  BEFORE_ORDER: t('Satın almadan önce bir soru'),
  ACCESSIBILITY: t('Erişilebilirlik ve özel ihtiyaç'),
  BUSINESS: t('İşletme başvurusu ve panel'),
  PERSONAL_DATA: t('Kişisel verilerim (KVKK)'),
  // V15 (D138): an order topic, never offered in the form without an order (TOPIC_ORDER)
  DATE_CHANGE: t('Tarih değişikliği'),
});
export const TOPIC_LABEL: Record<SupportTopic, string> = topicLabels(trT);
export const topicLabel = (k: SupportTopic, t: TFn = trT) => topicLabels(t)[k];

export const TOPIC_ORDER: SupportTopic[] = ['GENERAL', 'BEFORE_ORDER', 'ACCESSIBILITY', 'PERSONAL_DATA', 'BUSINESS'];

/** The one line under a case title: the order, else the topic. A case without an order never prints "Sipariş #null". */
export function caseOrigin(c: { orderId: string | null; topic?: SupportTopic | null }, t: TFn = trT): string {
  if (c.orderId) {
    const no = t('Sipariş #{orderNo}', { orderNo: c.orderId.slice(0, 8) }); // y5: the short number as everywhere
    return c.topic === 'DATE_CHANGE' ? `${no} · ${topicLabels(t).DATE_CHANGE}` : no;
  }
  return c.topic ? topicLabels(t)[c.topic] : t('Genel talep');
}

export interface SupportMessage {
  id: string;
  authorRole: SupportRole;
  authorUserId: string | null;
  body: string;
  createdAt: string;
  /** D134: COMPANY_QUESTION is Waylo asking the company, COMPANY_ANSWER its answer. */
  kind?: 'MESSAGE' | 'COMPANY_QUESTION' | 'COMPANY_ANSWER';
  /** Waylo-only remark, only ever in the admin view. */
  internal?: boolean;
  photoIds?: string[];
}

/** Flat shape of CaseResponse. messages is null in list views. */
export interface SupportCase {
  id: string;
  customerId: string;
  orderId: string | null;
  /** Set instead of orderId for a case without an order. */
  topic?: SupportTopic | null;
  orderItemId: string | null;
  supplierOrganizationId: string | null;
  subject: string;
  status: SupportStatus;
  createdAt: string;
  updatedAt: string;
  messages: SupportMessage[] | null;
  /** D134: Waylo waits for the company's answer since then. */
  companyAskedAt?: string | null;
  /** D134: outcome of a dispute, information only. */
  outcome?: { outcome: 'CUSTOMER_RIGHT' | 'COMPANY_RIGHT' | 'SETTLED'; amount: number | null; currency: string | null; reason: string; decidedAt: string } | null;
  /** V16: the customer wants contact only in writing (shown to Waylo and the company). */
  customerWrittenOnly?: boolean | null;
}

export interface SupportCapabilities {
  liveChat: boolean;
  channels: string[];
  hours: string | null;
  decisionPending: boolean;
}

export const SUBJECT_MAX = 150;
export const BODY_MAX = 4000;

const statusLabels = (t: TFn): Record<SupportStatus, string> => ({
  OPEN: t('Açık||talep durumu'),
  ANSWERED: t('Yanıtlandı'),
  CLOSED: t('Kapalı'),
});
export const STATUS_LABEL: Record<SupportStatus, string> = statusLabels(trT);
export const statusLabel = (s: SupportStatus, t: TFn = trT) => statusLabels(t)[s];

export type StatusTone = 'success' | 'warning' | 'error' | 'neutral';

export const STATUS_TONE: Record<SupportStatus, StatusTone> = {
  OPEN: 'warning',
  ANSWERED: 'success',
  CLOSED: 'neutral',
};

const roleLabels = (t: TFn): Record<SupportRole, string> => ({
  CUSTOMER: t('Müşteri'),
  PARTNER: t('İşletme'),
  ADMIN: 'Waylo',
});
export const ROLE_LABEL: Record<SupportRole, string> = roleLabels(trT);
export const roleLabel = (r: SupportRole, t: TFn = trT) => roleLabels(t)[r];

/** Anyone in the thread may reply until the case is closed. */
export function canReply(status: SupportStatus, role: SupportRole): boolean {
  return status !== 'CLOSED' && (role === 'CUSTOMER' || role === 'PARTNER' || role === 'ADMIN');
}

/** Partners cannot close cases (no partner close endpoint). */
/**
 * Support block A2: "Yeni yanıt" mark in the customer's list. A case has a new answer while it is ANSWERED and was
 * updated after the customer last opened it (seen: case id -> ISO time, kept on the device).
 */
export function hasNewAnswer(c: { id: string; status: SupportStatus; updatedAt: string }, seen: Readonly<Record<string, string>>): boolean {
  if (c.status !== 'ANSWERED') return false;
  const at = seen[c.id];
  return !at || Date.parse(c.updatedAt) > Date.parse(at);
}

/** A3: the customer's close button and the rule that a new message reopens the case. */
export const resolvedLabel = (t: TFn = trT) => t('Sorunum çözüldü');
export const reopenHint = (t: TFn = trT) => t('Sorununuz çözüldüyse "Sorunum çözüldü" ile kapatın. Yeni bir mesaj talebi yeniden açar ve ekibimiz yeniden bakar.');

export function canClose(status: SupportStatus, role: SupportRole): boolean {
  return status !== 'CLOSED' && (role === 'CUSTOMER' || role === 'ADMIN');
}

export function validateMessage(body: string, t: TFn = trT): string | null {
  if (!body.trim()) return t('Mesaj boş olamaz.');
  if (body.length > BODY_MAX) return t('Mesaj en fazla {count} karakter olabilir.', { count: BODY_MAX });
  return null;
}

export function validateNewCase(subject: string, message: string, t: TFn = trT): { subject: string | null; message: string | null } {
  let s: string | null = null;
  if (!subject.trim()) s = t('Konu boş olamaz.');
  else if (subject.length > SUBJECT_MAX) s = t('Konu en fazla {count} karakter olabilir.', { count: SUBJECT_MAX });
  return { subject: s, message: validateMessage(message, t) };
}

const noPhoneText = (t: TFn) => t('Telefonla destek henüz yok. Talebinize bu sayfadan yanıt verilir.');
export const NO_PHONE_TEXT = noPhoneText(trT);

export function capabilitiesText(cap: SupportCapabilities, t: TFn = trT): string {
  if (cap.decisionPending) return noPhoneText(t);
  const parts: string[] = [];
  if (cap.channels.length > 0) parts.push(t('Destek kanalları: {channels}.', { channels: cap.channels.join(', ') }));
  if (cap.hours) parts.push(t('Çalışma saatleri: {hours}.', { hours: cap.hours }));
  if (parts.length === 0) parts.push(t('Talebinize bu sayfadan yanıt verilir.'));
  return parts.join(' ');
}

/** Topic form: the topic ("Konu") is required, the title ("Başlık") and message as for an order case. */
export function validateNewTopicCase(topic: SupportTopic | '', subject: string, message: string, t: TFn = trT):
  { topic: string | null; subject: string | null; message: string | null } {
  let s: string | null = null;
  if (!subject.trim()) s = t('Başlık boş olamaz.');
  else if (subject.length > SUBJECT_MAX) s = t('Başlık en fazla {count} karakter olabilir.', { count: SUBJECT_MAX });
  return { topic: topic ? null : t('Bir konu seçin.'), subject: s, message: validateMessage(message, t) };
}

/** "?topic=BUSINESS" of /support: only the four known topics count. */
export function topicFromParam(value: string | null | undefined): SupportTopic | undefined {
  return TOPIC_ORDER.find(t => t === value);
}

export const SUPPORT_LIMIT_CODE = 'SUPPORT_LIMIT';

const enc = encodeURIComponent;

export const supportApi = {
  capabilities: () => api.get<SupportCapabilities>('/api/support/capabilities'),
  open: (req: { orderId?: string; topic?: SupportTopic; orderItemId?: string; subject: string; message: string }) =>
    api.post<SupportCase>('/api/me/support-cases', req),
  myList: () => api.get<SupportCase[]>('/api/me/support-cases'),
  myGet: (id: string) => api.get<SupportCase>(`/api/me/support-cases/${enc(id)}`),
  myReply: (id: string, body: string) => api.post<SupportCase>(`/api/me/support-cases/${enc(id)}/messages`, { body }),
  myClose: (id: string) => api.post<SupportCase>(`/api/me/support-cases/${enc(id)}/close`, {}),
  /** V16 (A4): "Bana yalnız yazın, aramayın". */
  myContactPreference: () => api.get<{ writtenOnly: boolean }>('/api/customers/me/contact-preference'),
  setMyContactPreference: (writtenOnly: boolean) => api.put<{ writtenOnly: boolean }>('/api/customers/me/contact-preference', { writtenOnly }),
  partnerList: (orgId: string) => api.get<SupportCase[]>(`/api/partner/organizations/${enc(orgId)}/support-cases`),
  partnerGet: (orgId: string, id: string) => api.get<SupportCase>(`/api/partner/organizations/${enc(orgId)}/support-cases/${enc(id)}`),
  partnerReply: (orgId: string, id: string, body: string) =>
    api.post<SupportCase>(`/api/partner/organizations/${enc(orgId)}/support-cases/${enc(id)}/messages`, { body }),
  /** Paged admin list (hog 01.01.2027): use with adminPage, answers X-Total-Count. */
  adminListPath: (status?: SupportStatus) => `/api/admin/support-cases${status ? `?status=${status}` : ''}`,
  adminList: (status?: SupportStatus) =>
    api.get<SupportCase[]>(`/api/admin/support-cases${status ? `?status=${status}` : ''}`),
  adminGet: (id: string) => api.get<SupportCase>(`/api/admin/support-cases/${enc(id)}`),
  adminReply: (id: string, body: string) => api.post<SupportCase>(`/api/admin/support-cases/${enc(id)}/messages`, { body }),
  adminClose: (id: string) => api.post<SupportCase>(`/api/admin/support-cases/${enc(id)}/close`, {}),
};

import { api } from '@/api';
import { trT, type TFn } from '@/i18n/i18n';

export type SupportStatus = 'OPEN' | 'ANSWERED' | 'CLOSED';
export type SupportRole = 'CUSTOMER' | 'PARTNER' | 'ADMIN';

/** Topic of a case without an order (PERSONA-FIXES 11.1). Twin of frontend/src/lib/support.ts. */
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

export const TOPIC_ORDER: SupportTopic[] = ['GENERAL', 'BEFORE_ORDER', 'ACCESSIBILITY', 'PERSONAL_DATA', 'BUSINESS'];

/** The one line under a case title: the order, else the topic. Never "Sipariş #null". */
export function caseOrigin(c: { orderId: string | null; topic?: SupportTopic | null }, t: TFn = trT): string {
  if (c.orderId) {
    const no = t('Sipariş #{orderNo}', { orderNo: c.orderId.slice(0, 8) });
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
  /** D134: Waylo asking the company, and the company's answer. */
  kind?: 'MESSAGE' | 'COMPANY_QUESTION' | 'COMPANY_ANSWER';
  photoIds?: string[];
}

/** CaseResponse. messages is null in list views. */
export interface SupportCase {
  id: string;
  customerId: string;
  orderId: string | null;
  topic?: SupportTopic | null;
  orderItemId: string | null;
  supplierOrganizationId: string | null;
  subject: string;
  status: SupportStatus;
  createdAt: string;
  updatedAt: string;
  messages: SupportMessage[] | null;
  /** D134: outcome of a dispute, information only. */
  outcome?: { outcome: DisputeOutcome; amount: number | null; currency: string | null; reason: string; decidedAt: string } | null;
  /** V16: the customer wants contact only in writing (shown to Waylo and the company). */
  customerWrittenOnly?: boolean | null;
  /** Set while Waylo waits for the company's answer ("Firmaya sor"). */
  companyAskedAt?: string | null;
}

export type DisputeOutcome = 'CUSTOMER_RIGHT' | 'COMPANY_RIGHT' | 'SETTLED';
export const OUTCOME_LABEL: Record<DisputeOutcome, string> = {
  CUSTOMER_RIGHT: 'Müşteri haklı',
  COMPANY_RIGHT: 'Firma haklı',
  SETTLED: 'Uzlaşıldı',
};
/** Same sentence as the web (lib/support-dispute.ts OUTCOME_NOTICE). */
export const OUTCOME_NOTICE = 'Bu sonuç bilgi içindir. Waylo para hareketi yapmaz, tutarı firma ile müşteri arasında depozitodan düşülür ya da iade edilir.';

export interface SupportCapabilities {
  liveChat: boolean;
  channels: string[];
  hours: string | null;
  decisionPending: boolean;
}

export const SUBJECT_MAX = 150;
export const BODY_MAX = 4000;

const statusLabels = (t: TFn): Record<SupportStatus, string> => ({ OPEN: t('Açık||talep durumu'), ANSWERED: t('Yanıtlandı'), CLOSED: t('Kapalı') });
const roleLabels = (t: TFn): Record<SupportRole, string> => ({ CUSTOMER: t('Müşteri'), PARTNER: t('İşletme'), ADMIN: 'Waylo' });
export const STATUS_LABEL: Record<SupportStatus, string> = statusLabels(trT);
export const ROLE_LABEL: Record<SupportRole, string> = roleLabels(trT);
export const statusLabel = (s: SupportStatus, t: TFn = trT) => statusLabels(t)[s];
export const roleLabel = (r: SupportRole, t: TFn = trT) => roleLabels(t)[r];
export const topicLabel = (k: SupportTopic, t: TFn = trT) => topicLabels(t)[k];

export function canReply(status: SupportStatus, role: SupportRole = 'CUSTOMER'): boolean {
  return status !== 'CLOSED' && (role === 'CUSTOMER' || role === 'PARTNER' || role === 'ADMIN');
}

/** Partners cannot close cases. */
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

export function canClose(status: SupportStatus, role: SupportRole = 'CUSTOMER'): boolean {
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

export function validateNewTopicCase(topic: SupportTopic | null, subject: string, message: string, t: TFn = trT):
  { topic: string | null; subject: string | null; message: string | null } {
  let s: string | null = null;
  if (!subject.trim()) s = t('Başlık boş olamaz.');
  else if (subject.length > SUBJECT_MAX) s = t('Başlık en fazla {count} karakter olabilir.', { count: SUBJECT_MAX });
  return { topic: topic ? null : t('Bir konu seçin.'), subject: s, message: validateMessage(message, t) };
}

export function capabilitiesText(cap: SupportCapabilities, t: TFn = trT): string {
  if (cap.decisionPending) return noPhoneText(t);
  const parts: string[] = [];
  if (cap.channels.length > 0) parts.push(t('Destek kanalları: {channels}.', { channels: cap.channels.join(', ') }));
  if (cap.hours) parts.push(t('Çalışma saatleri: {hours}.', { hours: cap.hours }));
  if (parts.length === 0) parts.push(t('Talebinize bu sayfadan yanıt verilir.'));
  return parts.join(' ');
}

export function supportErrorMessage(err: { status?: number; code?: string | null; message?: string }, t: TFn = trT): string {
  if (err.code === 'CASE_CLOSED') return t('Bu talep kapatılmış, yanıt eklenemez.');
  if (err.status === 404) return t('Talep bulunamadı.');
  if (err.status === 0) return t('Sunucuya bağlanılamıyor. İnternet bağlantınızı kontrol edin.');
  return err.message || t('İşlem başarısız.');
}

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
};

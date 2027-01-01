import { api } from './api';
import type { CarMoney, ReturnDetail } from './car-return';
import type { SupportCase } from './support';
import { OBJECTION_TOPIC } from './car-return';

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (raw, v) => { const s = raw.split('||')[0]; return v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s; };

/** D134: the car return dispute case file (support case with topic "Araç iadesi ve hasar"). */
export type DisputeOutcome = 'CUSTOMER_RIGHT' | 'COMPANY_RIGHT' | 'SETTLED';

export const OUTCOME_ORDER: DisputeOutcome[] = ['CUSTOMER_RIGHT', 'COMPANY_RIGHT', 'SETTLED'];

const outcomeLabels = (t: TFn): Record<DisputeOutcome, string> => ({
  CUSTOMER_RIGHT: t('Müşteri haklı'),
  COMPANY_RIGHT: t('Firma haklı'),
  SETTLED: t('Uzlaşıldı'),
});
export const outcomeLabel = (o: DisputeOutcome, t: TFn = trT) => outcomeLabels(t)[o];

/** One sentence everybody reads under the outcome: Waylo records it, the money stays between customer and company. */
export const OUTCOME_NOTICE = 'Bu sonuç bilgi içindir. Waylo para hareketi yapmaz, tutarı firma ile müşteri arasında depozitodan düşülür ya da iade edilir.';

export const DISPUTE_WAIT_DAYS = 3;

export function isDispute(c: Pick<SupportCase, 'subject' | 'orderId'>): boolean {
  return c.subject === OBJECTION_TOPIC && !!c.orderId;
}

/** The car item of the disputed order: the case's own item, else the only car of the order. */
export function disputedCar(cars: CarMoney[], orderItemId: string | null): CarMoney | null {
  if (orderItemId) return cars.find(c => c.orderItemId === orderItemId) ?? null;
  return cars.length === 1 ? cars[0] : null;
}

export interface OutcomeForm { outcome: DisputeOutcome | ''; amount: string; reason: string }

export function outcomeErrors(f: OutcomeForm, t: TFn = trT): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.outcome) e.outcome = t('Bir sonuç seçin.');
  const amount = f.amount.trim().replace(',', '.');
  if (f.outcome === 'SETTLED' && !amount) e.amount = t('Uzlaşılan tutarı yazın (tutar yoksa 0).');
  else if (amount && !(/^\d{1,10}(\.\d{1,2})?$/.test(amount))) e.amount = t('Tutarı sayı olarak yazın, örnek: 750 ya da 750,50.');
  const reason = f.reason.trim();
  if (reason.length < 5) e.reason = t('Gerekçeyi en az 5 karakterle yazın.');
  else if (reason.length > 1000) e.reason = t('Gerekçe en fazla 1000 karakter olabilir.');
  return e;
}

export function outcomeBody(f: OutcomeForm): { outcome: DisputeOutcome; amount: number | null; currency: string | null; reason: string } {
  const amount = f.amount.trim().replace(',', '.');
  return { outcome: f.outcome as DisputeOutcome, amount: amount ? Number(amount) : null, currency: amount ? 'TRY' : null, reason: f.reason.trim() };
}

export interface WaitingDisputes { count: number; oldestCreatedAt: string | null; caseIds: string[] }

const enc = encodeURIComponent;
const partner = (orgId: string) => `/api/partner/organizations/${enc(orgId)}/support-cases`;

export const disputeApi = {
  // operations
  adminOrderCars: (orderId: string) => api.get<CarMoney[]>(`/api/admin/orders/${enc(orderId)}/car-returns`),
  adminReturn: (rentalId: string) => api.get<ReturnDetail>(`/api/admin/car-rentals/${enc(rentalId)}/return`),
  adminReturnPhoto: (rentalId: string, photoId: string) =>
    api.getBlob(`/api/admin/car-rentals/${enc(rentalId)}/return/photos/${enc(photoId)}`),
  adminNote: (id: string, body: string) =>
    api.post<SupportCase>(`/api/admin/support-cases/${enc(id)}/messages`, { body, internal: true }),
  askCompany: (id: string, body: string) =>
    api.post<SupportCase>(`/api/admin/support-cases/${enc(id)}/company-question`, { body }),
  decide: (id: string, body: ReturnType<typeof outcomeBody>) =>
    api.post<SupportCase>(`/api/admin/support-cases/${enc(id)}/outcome`, body),
  waiting: () => api.get<WaitingDisputes>('/api/admin/support-cases/disputes-waiting'),
  adminPhoto: (id: string, photoId: string) => api.getBlob(`/api/admin/support-cases/${enc(id)}/photos/${enc(photoId)}`),
  // company
  partnerUpload: (orgId: string, id: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.postForm<{ id: string; fileName: string }>(`${partner(orgId)}/${enc(id)}/photos`, fd);
  },
  partnerReply: (orgId: string, id: string, body: string, photoIds: string[]) =>
    api.post<SupportCase>(`${partner(orgId)}/${enc(id)}/messages`, { body, photoIds }),
  partnerPhoto: (orgId: string, id: string, photoId: string) => api.getBlob(`${partner(orgId)}/${enc(id)}/photos/${enc(photoId)}`),
  // customer
  myPhoto: (id: string, photoId: string) => api.getBlob(`/api/me/support-cases/${enc(id)}/photos/${enc(photoId)}`),
};

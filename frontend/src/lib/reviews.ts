/** Verified hotel review API client (RM-29). */
import { api } from '@/lib/api';
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export interface HotelReview {
  /** D135: "Ayşe K." (first name and initial), absent on older reviews and servers. */
  reviewerName?: string | null;
  id: string;
  hotelId: string;
  score: number;
  text: string | null;
  status: 'PUBLISHED' | 'HIDDEN' | null;
  partnerResponse: string | null;
  respondedAt: string | null;
  createdAt: string;
  orderItemId: string | null;
  moderationReason: string | null;
  moderatedAt: string | null;
}

export interface HotelReviewPage {
  items: HotelReview[];
  page: number;
  size: number;
  total: number;
  averageScore: number | null;
  reviewCount: number;
}

export interface ReviewableItem {
  orderItemId: string;
  hotelId: string;
  hotelName: string;
  description: string;
  checkIn: string | null;
  checkOut: string | null;
  /** D135: the name the review will show ("Ayşe K."), null without a guest name on the order item. */
  reviewerName?: string | null;
}

export const reviewApi = {
  publicList: (hotelId: string, page = 0, size = 10) =>
    api.get<HotelReviewPage>(`/api/hotels/${encodeURIComponent(hotelId)}/reviews?page=${page}&size=${size}`),
  reviewable: () => api.get<ReviewableItem[]>('/api/me/reviewable-hotel-items'),
  /** hideName (D135): "Adımı gösterme", the review shows "Waylo misafiri". */
  create: (orderItemId: string, score: number, text: string, hideName = false) =>
    api.post<HotelReview>('/api/me/hotel-reviews', { orderItemId, score, text: text.trim() || null, ...(hideName ? { hideName: true } : {}) }),
  partnerList: (orgId: string, page = 0, size = 20) =>
    api.get<HotelReviewPage>(`/api/partner/organizations/${encodeURIComponent(orgId)}/hotel-reviews?page=${page}&size=${size}`),
  respond: (orgId: string, id: string, text: string) =>
    api.post<HotelReview>(`/api/partner/organizations/${encodeURIComponent(orgId)}/hotel-reviews/${encodeURIComponent(id)}/response`, { text }),
  adminList: (status: string, page = 0, size = 20) =>
    api.get<HotelReviewPage>(`/api/admin/hotel-reviews?page=${page}&size=${size}${status ? `&status=${status}` : ''}`),
  moderate: (id: string, status: 'PUBLISHED' | 'HIDDEN', reason: string) =>
    api.post<HotelReview>(`/api/admin/hotel-reviews/${encodeURIComponent(id)}/moderate`, { status, reason }),
};

/** "4.5" style label, null when there is no score. */
export function scoreLabel(score: number | null | undefined): string | null {
  return score == null ? null : score.toFixed(1);
}

/** When a stay becomes reviewable (RM-29: a recorded check-out is required). */
export const reviewWhenHint = (t: TFn = trT) => t('Konaklamanız tamamlanıp çıkışınız (check-out) kaydedildikten sonra değerlendirme yapabilirsiniz.');
export const REVIEW_WHEN_HINT = reviewWhenHint();

const reviewReasonMessages = (t: TFn): Record<string, string> => ({
  REVIEW_NOT_CHECKED_OUT: `${t('Bu konaklama için çıkışınız (check-out) henüz kaydedilmedi.')} ${reviewWhenHint(t)}`,
  REVIEW_NOT_CHECKED_IN: t('Bu konaklama için giriş (check-in) kaydedilmediği için değerlendirme yapılamıyor.'),
  REVIEW_CANCELLED_OR_NO_SHOW: t('İptal edilen veya gelinmeyen konaklamalar değerlendirilemez.'),
  REVIEW_ORDER_NOT_CONFIRMED: t('Siparişiniz onaylanmadığı için değerlendirme yapılamıyor.'),
  ORG_MEMBER_CANNOT_REVIEW: t('Bu otelin işletmesinde çalışan hesaplar otele değerlendirme yapamaz.'),
});
export const REVIEW_REASON_MESSAGE: Record<string, string> = reviewReasonMessages(trT);

/** Turkish message for a failed review submission; unknown codes keep the server message. */
export function reviewErrorMessage(code: string | null | undefined, fallback: string, t: TFn = trT): string {
  return (code && reviewReasonMessages(t)[code]) || fallback || t('Değerlendirme gönderilemedi');
}
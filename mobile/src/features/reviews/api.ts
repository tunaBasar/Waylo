import { api } from '@/api';
import { trT, type TFn } from '@/i18n/i18n';

export interface HotelReview {
  id: string; hotelId: string; score: number; text: string | null; partnerResponse: string | null; createdAt: string;
  /** D135: "Ayşe K." (first name and initial), absent on older reviews and servers. */
  reviewerName?: string | null;
}
export interface HotelReviewPage { items: HotelReview[]; page: number; size: number; total: number; averageScore: number | null; reviewCount: number }
export interface ReviewableItem { orderItemId: string; hotelId: string; hotelName: string; description: string; checkIn: string | null; checkOut: string | null; reviewerName?: string | null }

export const MAX_REVIEW_TEXT = 2000;

/** Returns an error message or null. Score is an integer 1..5. */
export function validateReview(score: number, text: string, t: TFn = trT): string | null {
  if (!Number.isInteger(score) || score < 1 || score > 5) return t('Puan 1 ile 5 arasında olmalı.');
  if (text.trim().length > MAX_REVIEW_TEXT) return t('Yorum en fazla {count} karakter olabilir.', { count: MAX_REVIEW_TEXT });
  return null;
}

export const reviewWhenHint = (t: TFn = trT) => t('Konaklamanız tamamlanıp çıkışınız (check-out) kaydedildikten sonra değerlendirme yapabilirsiniz.');
export const REVIEW_WHEN_HINT = reviewWhenHint(trT);

const reviewReasons = (t: TFn): Record<string, string> => ({
  REVIEW_NOT_CHECKED_OUT: `${t('Bu konaklama için çıkışınız (check-out) henüz kaydedilmedi.')} ${reviewWhenHint(t)}`,
  REVIEW_NOT_CHECKED_IN: t('Bu konaklama için giriş (check-in) kaydedilmediği için değerlendirme yapılamıyor.'),
  REVIEW_CANCELLED_OR_NO_SHOW: t('İptal edilen veya gelinmeyen konaklamalar değerlendirilemez.'),
  REVIEW_ORDER_NOT_CONFIRMED: t('Siparişiniz onaylanmadığı için değerlendirme yapılamıyor.'),
  ORG_MEMBER_CANNOT_REVIEW: t('Bu otelin işletmesinde çalışan hesaplar otele değerlendirme yapamaz.'),
});

/** Turkish message for a review submission error. Unknown codes fall back to the given text. */
export function reviewErrorMessage(err: { status?: number; code?: string | null; message?: string }, t: TFn = trT): string {
  const reasons = reviewReasons(t);
  if (err.code && reasons[err.code]) return reasons[err.code];
  if (err.status === 0) return t('Sunucuya bağlanılamıyor. Lütfen internet bağlantınızı kontrol edin.');
  return err.message || t('Yorum gönderilemedi');
}

export const scoreLabel = (s: number | null | undefined) => (s == null ? null : s.toFixed(1));

/** '4,6 / 5 (328 değerlendirme)' with a Turkish decimal comma, or null when there are no reviews or no average. */
export function scoreText(average: number | null | undefined, count: number | null | undefined, t: TFn = trT, locale = 'tr-TR'): string | null {
  if (average == null || !count || count <= 0) return null;
  const score = locale.startsWith('tr') ? average.toFixed(1).replace('.', ',') : average.toFixed(1);
  return t('{score} / 5 ({count} değerlendirme)', { score, count });
}

export const reviewsApi = {
  list: (hotelId: string, page = 0, size = 10) =>
    api.get<HotelReviewPage>(`/api/hotels/${encodeURIComponent(hotelId)}/reviews?page=${page}&size=${size}`),
  reviewable: () => api.get<ReviewableItem[]>('/api/me/reviewable-hotel-items'),
  /** hideName (D135): "Adımı gösterme", the review shows "Waylo misafiri". */
  create: (orderItemId: string, score: number, text: string, hideName = false) =>
    api.post<HotelReview>('/api/me/hotel-reviews', { orderItemId, score, text: text.trim() || null, ...(hideName ? { hideName: true } : {}) }),
};

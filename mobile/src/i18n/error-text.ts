// DECISIONS-3112-CONTRACT 9.3: one map from server error code to customer text, the same on web and app.
// Byte-identical twins: frontend/src/lib/error-text.ts and mobile/src/i18n/error-text.ts (a test compares them).
// No imports on purpose: tests load the file on its own. Codes are the `error` field of the API answer (ApiError.code).

/** Turkish text per error code; the English comes from locales/en.json through `t`. */
export const ERROR_TEXT: Readonly<Record<string, string>> = {
  // connection and platform
  NETWORK: 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.',
  TIMEOUT: 'Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.',
  SERVICE_UNAVAILABLE: 'Servis şu an yanıt vermiyor (yeniden başlıyor olabilir). Biraz sonra tekrar deneyin.',
  DEPENDENCY_UNAVAILABLE: 'Servis geçici olarak kullanılamıyor, biraz sonra tekrar deneyin.',
  UNSUCCESSFUL: 'İşlem tamamlanamadı',
  VALIDATION_ERROR: 'Girdiğiniz bilgileri kontrol edin.',
  ACCESS_DENIED: 'Bu işlem için yetkiniz yok.',
  ADMIN_CANNOT_PURCHASE: 'Platform yöneticisi hesabı ile satın alma yapılamaz, müşteri hesabı kullanın.',
  COMMISSION_RATE_MISSING: 'Bu ürün şu anda satışa kapalı. Lütfen daha sonra tekrar deneyin veya destek ile iletişime geçin.',
  CONCURRENT_MODIFICATION: 'Bu kayıt siz düzenlerken başka biri tarafından değiştirildi. Güncel bilgiler yüklendi, tekrar deneyin.',
  TOO_MANY_ATTEMPTS: 'Çok fazla başarısız deneme. Bir dakika sonra tekrar deneyin.',
  // cart and payment
  CART_ITEM_EXPIRED: 'Bu ürünün ayırma süresi doldu. Ürünü kaldırıp yeniden seçin.',
  SUPPLIER_NOT_PAYABLE: 'Bu ürünün satıcısı ödeme almaya henüz hazır değil.',
  AMOUNT_ABOVE_PROVIDER_LIMIT: 'Bu tutarda tek ödeme şu an alınamıyor, sepeti bölerek deneyin.',
  PROVIDER_UNAVAILABLE: 'Ödeme sağlayıcısına şu an ulaşılamıyor, birkaç dakika sonra tekrar deneyin.',
  CHECKOUT_REQUIRED: 'Ödeme başlatılamadı. Sayfayı yenileyip tekrar deneyin.',
  CHECKOUT_NOT_SUPPORTED: 'Ödeme başlatılamadı. Sayfayı yenileyip tekrar deneyin.',
  LEGAL_ACCEPTANCE_REQUIRED: 'Ödemeye geçmek için siparişin sözleşme onay kutusunu işaretleyin.',
  LEGAL_ACCEPTANCE_UNAVAILABLE: 'Onayınız şu anda doğrulanamadı, ödeme alınmadı. Lütfen tekrar deneyin.',
  DRIVER_LICENCE_NOT_APPROVED: 'Ehliyet henüz onaylanmadı. Araç teslim edilemez.',
  PAYMENT_SERVICE_UNAVAILABLE: 'Ödeme servisi şu an kullanılamıyor, kupon kullanılmadı. Tekrar deneyin.',
  ORDER_CANCELLED_NOT_CHARGED: 'Sipariş iptal edildiği için ödeme alınmadı, kartınızdan para çekilmedi.',
  // promo codes and points
  PROMO_CODE_INVALID: 'Promosyon kodu geçersiz veya bu ürün için kullanılamaz.',
  PROMO_CODE_EXPIRED: 'Promosyon kodunun süresi dolmuş.',
  PROMO_CODE_MAX_USES_REACHED: 'Promosyon kodunun kullanım hakkı dolmuş.',
  MIN_ORDER_NOT_MET: 'Sipariş tutarı bu kod için gereken minimum tutarın altında.',
  DISCOUNT_EXCEEDS_PARTNER_SHARE: 'Bu kod bu sipariş için uygulanamıyor.',
  PRICING_UNAVAILABLE: 'Promosyon kodu şu an doğrulanamıyor, tekrar deneyin veya kodu kaldırın.',
  LOYALTY_CAP: 'Puanla, diğer indirimler düşüldükten sonra kalan tutarın en fazla yarısı ödenebilir. Biletinizi indirim kuponu zaten karşılıyorsa puan kullanılamaz. Puan kullanımını kapatıp yeniden deneyin.',
  LOYALTY_INSUFFICIENT: 'Puan bakiyeniz bu kullanım için yetersiz.',
  LOYALTY_STEP: 'Puanlar 100 ve katları olarak kullanılabilir.',
  LOYALTY_CURRENCY: 'Puan yalnızca TL ile ödenen siparişlerde kullanılabilir.',
  // flights
  OFFER_EXPIRED: 'Teklifin süresi doldu, lütfen yeniden arama yapın.',
  INVALID_OFFER: 'Teklif geçersiz, lütfen yeniden arama yapın.',
  FARE_CHANGED: 'Ücret değişti, lütfen yeniden arama yapın.',
  SCHEDULE_CHANGED: 'Uçuş saatleri değişti, lütfen yeniden arama yapın.',
  NO_SEAT_AVAILABLE: 'Bu kabinde yeterli boş koltuk kalmadı.',
  PASSENGER_COUNT_UNSUPPORTED: 'En fazla 9 yolcu seçilebilir.',
  PASSENGER_COUNT_MISMATCH: 'Bu teklif farklı bir yolcu sayısı için. Lütfen yeniden arama yapın.',
  PASSENGER_DATA_INVALID: 'Yolcu bilgileri havayolu tarafından kabul edilmedi, kimlikteki gibi kontrol edin.',
  PASSENGER_DATA_REQUIRED: 'Yolcu bilgileri eksik, istenen tüm alanları doldurun.',
  DUPLICATE_SEAT: 'Aynı koltuk iki yolcuya seçilemez.',
  SEAT_ALREADY_RESERVED: 'Seçilen koltuk başka bir yolcu tarafından alındı, başka koltuk seçin.',
  SEAT_CABIN_MISMATCH: 'Seçilen koltuk bu teklifin kabininde değil.',
  SEAT_EXIT_ROW: 'Acil çıkış sırası 18 yaşından küçükler ve kucağında bebek olan yolcular için seçilemez.',
  INVALID_CABIN: 'Geçersiz kabin seçimi. Lütfen yeniden arama yapın.',
  FLIGHT_NOT_BOOKABLE: 'Bu uçuş satışa kapalı.',
  FLIGHT_SELLER_NOT_CONFIGURED: 'Uçuş satışı şu an açık değil.',
  SUPPLIER_UNAVAILABLE: 'Havayolu sistemine şu an ulaşılamıyor, biraz sonra yeniden deneyin.',
  HOLD_NOT_EXTENDABLE: 'Havayolunun ayırma süresi doldu. Uçuşu yeniden seçin.',
  HOLD_EXPIRED: 'Ayırma süresi doldu. Uçuşu yeniden seçin.',
  // hotels
  ROOMS_EXCEED_ADULTS: 'Her odada en az bir yetişkin olmalı.',
  HOTEL_NOT_BOOKABLE: 'Bu otel şu anda rezervasyona açık değil.',
  RATE_PLAN_NOT_BOOKABLE: 'Bu oda şu anda satışa kapalı. Başka bir oda seçin.',
  OCCUPANCY_EXCEEDED: 'Bu oda seçtiğiniz kişi sayısına uygun değil. Oda sayısını artırın ya da başka bir oda seçin.',
  INVENTORY_UNAVAILABLE: 'Bu tarihlerde bu odadan yeterli sayıda boş oda kalmadı.',
  // split bill and friends
  SPLIT_NOT_FRIENDS: 'Seçilen kişilerin hepsi arkadaşınız olmalı.',
  SPLIT_TOO_LATE: 'Hizmet yakında başlıyor, arkadaşlarınızın ödemesi için yeterli süre kalmadı. Bu siparişi bölüşmeden ödeyin.',
  SPLIT_HOLD_UNAVAILABLE: 'Bu siparişteki uçuşun fiyatını havayolu 24 saat tutmadığı için hesap bölüştürülemez.',
  SPLIT_EXISTS: 'Bu sipariş zaten bölüşülüyor.',
  SPLIT_NOT_OPEN: 'Bölüşme artık açık değil.',
  SPLIT_PARTICIPANTS_INVALID: 'Katılımcı seçimi geçersiz: 1 ile 9 arkadaş seçin.',
  SPLIT_NOT_AVAILABLE: 'Bu siparişte bölüşerek ödeme şu an kullanılamıyor.',
  SHARE_STATE_INVALID: 'Bu pay için bu işlem şu an yapılamaz.',
  SHARE_ALREADY_PAID: 'Bu pay zaten ödendi.',
  ORDER_NOT_SPLITTABLE: 'Bu sipariş bölüşülemez. Ödemesi başlamamış bir sipariş olmalı.',
  ORDER_IS_SPLIT: 'Bu sipariş bölüştürüldü, herkes kendi payını öder.',
  NOT_AWAITING_PAYMENT: 'Ödenmiş ya da iptal edilmiş sipariş bölüşülemez.',
  PAYMENT_STARTED: 'Ödemesi başlamış sipariş bölüşülemez.',
  WINDOW_PASSED: 'Bölüşme süresi geçti.',
  CONSENT_CODE_INVALID: 'Kod hatalı ya da süresi dolmuş.',
  CONSENT_CODE_REQUIRED: 'Başkasının payını ödemek için onay kodu gerekir.',
  CONSENT_NOT_NEEDED: 'Kendi payınız için onay kodu gerekmez.',
  CONSENT_REQUEST_LIMIT: 'Çok fazla onay kodu istendi. Bir saat sonra tekrar deneyin.',
  FRIENDS_UNAVAILABLE: 'Arkadaş listesi şu an kontrol edilemiyor, biraz sonra tekrar deneyin.',
  FRIEND_REQUEST_LIMIT: 'Bugün çok fazla arkadaşlık isteği gönderdiniz. Yarın tekrar deneyin.',
  // coupons and reviews
  INVALID_VOUCHER: 'Geçersiz kupon.',
  NOT_YET_VALID: 'Kupon henüz geçerli değil.',
  ALREADY_REDEEMED: 'Bu kupon daha önce kullanılmış.',
  REVIEW_NOT_CHECKED_IN: 'Bu konaklama için giriş (check-in) kaydedilmediği için değerlendirme yapılamıyor.',
  REVIEW_CANCELLED_OR_NO_SHOW: 'İptal edilen veya gelinmeyen konaklamalar değerlendirilemez.',
  REVIEW_ORDER_NOT_CONFIRMED: 'Siparişiniz onaylanmadığı için değerlendirme yapılamıyor.',
  ORG_MEMBER_CANNOT_REVIEW: 'Bu otelin işletmesinde çalışan hesaplar otele değerlendirme yapamaz.',
  PRICE_ALERT_INVALID: 'Bu arama için alarm kurulamaz. Tarih ve yolcu sayısını kontrol edin.',
};

/** Shown in English for a server text the dictionary does not know (never the raw server wording). */
export const GENERIC_ERROR_TEXT = 'İşlem tamamlanamadı. Lütfen tekrar deneyin.';

type T = (text: string, values?: Readonly<Record<string, string | number>>) => string;

/**
 * The customer text for a failed request: the mapped text of its code first. Without a mapped code Turkish keeps the
 * server message as before; English shows the message only when the dictionary translates it, else the generic text.
 */
export function errorText(err: unknown, t: T = s => s, lang: 'tr' | 'en' = 'tr', fallback: string = GENERIC_ERROR_TEXT): string {
  const e = (err && typeof err === 'object' ? err : null) as { code?: unknown; message?: unknown } | null;
  const code = typeof e?.code === 'string' ? e.code : null;
  if (code && Object.prototype.hasOwnProperty.call(ERROR_TEXT, code)) return t(ERROR_TEXT[code]);
  const message = typeof e?.message === 'string' ? e.message.trim() : '';
  if (!message) return t(fallback);
  if (lang === 'tr') return message;
  const translated = t(message);
  return translated !== message ? translated : t(fallback);
}

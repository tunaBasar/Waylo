/**
 * i1 (01.01.2027): one true sentence per error code the server can send when a cart or an order is created. An unknown
 * code never gets a specific sentence (it used to say "a price lock ran out" for every 422, also for a wrong promo code).
 * The web (frontend/src/lib/checkout-errors.ts) and the app (mobile/src/features/orders/checkoutErrors.ts) keep the same
 * table; test: __tests__/checkout-errors.test.ts and e2e-free unit tests on the web.
 */
export const LOCK_EXPIRED_TEXT = 'Sepetteki bir fiyat kilidinin süresi doldu. Ürünü kaldırıp yeniden seçin.';
export const CHECKOUT_FALLBACK_TEXT = 'Sepet satın alınamadı. Bilgileri kontrol edip tekrar deneyin.';

export const CHECKOUT_ERROR_TEXT: Readonly<Record<string, string>> = {
  // a price lock (quote, offer, hold) of an item ran out or was used
  QUOTE_EXPIRED: LOCK_EXPIRED_TEXT,
  OFFER_EXPIRED: LOCK_EXPIRED_TEXT,
  HOLD_EXPIRED: LOCK_EXPIRED_TEXT,
  CART_ITEM_EXPIRED: LOCK_EXPIRED_TEXT,
  QUOTE_ALREADY_USED: 'Bu fiyat teklifi zaten bir siparişte kullanıldı. Ürünü yeniden seçin.',
  TOUR_HOLD_GONE: LOCK_EXPIRED_TEXT,
  // promo codes (pricing-service)
  PROMO_CODE_INVALID: 'Promosyon kodu geçersiz veya bu ürün için kullanılamaz.',
  PROMO_CODE_EXPIRED: 'Promosyon kodunun süresi dolmuş.',
  PROMO_CODE_MAX_USES_REACHED: 'Promosyon kodunun kullanım hakkı dolmuş.',
  MIN_ORDER_NOT_MET: 'Sipariş tutarı bu kod için gereken minimum tutarın altında.',
  DISCOUNT_EXCEEDS_PARTNER_SHARE: 'Bu kod bu sipariş için uygulanamıyor.',
  PRICING_UNAVAILABLE: 'Promosyon kodu şu an doğrulanamıyor, tekrar deneyin veya kodu kaldırın.',
  // availability
  NO_VEHICLE_AVAILABLE: 'Bu tarihlerde bu sınıfta boş araç kalmadı.',
  SEAT_TAKEN: 'Seçtiğiniz koltuk az önce satıldı. Başka bir koltuk seçin.',
  SEAT_ALREADY_RESERVED: 'Seçtiğiniz koltuk az önce satıldı. Başka bir koltuk seçin.',
  DUPLICATE_SEAT: 'Aynı koltuk iki yolcuya seçilmiş.',
  TOUR_SOLD_OUT: 'Bu tur kalkışında yeterli yer kalmadı.',
  DEPARTURE_NOT_ON_SALE: 'Bu tur kalkışı şu an satışta değil.',
  TOUR_NOT_AVAILABLE: 'Bu tur şu an satışta değil.',
  SINGLE_ROOM_NOT_OFFERED: 'Bu tur tek kişilik oda sunmuyor.',
  HOTEL_NOT_BOOKABLE: 'Bu otel şu anda rezervasyona açık değil.',
  EXTRAS_NOT_AVAILABLE: 'Seçtiğiniz ek hizmetlerden biri artık sunulmuyor.',
  AGENCY_NOT_VERIFIED: 'Bu acente şu an satış yapamıyor.',
  // travellers
  INVALID_IDENTITY: 'Bir yolcunun kimlik bilgisi geçersiz.',
  DUPLICATE_IDENTITY: 'Aynı kimlik numarası iki yolcuda kullanılmış.',
  INVALID_BIRTH_DATE: 'Bir yolcunun doğum tarihi geçersiz.',
  PASSENGER_AGE_MISMATCH: 'Bir yolcunun yaşı seçilen yolcu türüne uymuyor.',
  AGE_NOT_ALLOWED: 'Bir yolcunun yaşı bu ürün için uygun değil.',
  GUARDIAN_REQUIRED: '18 yaşından küçük yolcular için veli bilgisi gerekli.',
  INVALID_PASSENGERS: 'Yolcu bilgileri eksik veya hatalı.',
  GUEST_NAME_INVALID: 'Misafir adı geçersiz.',
  VALIDATION_ERROR: 'Bir bilgi eksik veya hatalı. Bilgileri kontrol edip tekrar deneyin.',
  // selling state
  COMMISSION_RATE_MISSING: 'Bu ürün için satış henüz açık değil.',
  CURRENCY_MISMATCH: 'Sepetteki ürünler farklı para birimlerinde, ayrı ayrı satın alın.',
  ADMIN_CANNOT_PURCHASE: 'Platform yöneticisi hesabı ile satın alma yapılamaz.',
  PAYMENT_SERVICE_UNAVAILABLE: 'Bir servis şu an yanıt vermiyor, tekrar deneyin.',
  TOO_MANY_OPEN_ORDERS: 'Ödeme bekleyen siparişleriniz sınıra ulaştı. Yeni sipariş için birini ödeyin ya da iptal edin.',
  DRIVER_LICENCE_PENDING: 'Ehliyetiniz henüz incelemede.',
};

/** The sentence of a known code, else a neutral one by status (never a specific claim for an unknown code). */
export function checkoutErrorSentence(code: string | null | undefined, status: number | undefined): string {
  if (code && CHECKOUT_ERROR_TEXT[code]) return CHECKOUT_ERROR_TEXT[code];
  if (status === 0) return 'Sunucuya bağlanılamıyor. Fiyat ve stok için internet gerekir.';
  if (status === 503) return 'Bir servis şu an yanıt vermiyor, tekrar deneyin.';
  if (status === 409 && !code) return 'Müsaitlik kalmadı.';
  return CHECKOUT_FALLBACK_TEXT;
}

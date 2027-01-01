/** Twin of mobile/src/features/orders/hotelDesk.ts, keep both identical below this comment. */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/**
 * i7-3 "At the hotel desk": what a guest brings to the reception of a paid hotel item. Only facts Waylo has: the QR
 * and the short code of the voucher, an identity document for every guest (hotels in Türkiye register guests with an
 * identity document, Law 1774), and that the hotel sets the check-in time. Waylo stores no check-in hours and no
 * "card for extras" rule of a hotel, so nothing is said about them.
 */
export const HOTEL_DESK_TITLE = 'Otel resepsiyonunda';

export function hotelDeskLines(hasShortCode: boolean, t: TFn = fill): string[] {
  return [
    hasShortCode
      ? t('Bu karekodu gösterin. Okunmazsa kısa kodu söyleyin.')
      : t('Bu karekodu gösterin.'),
    t('Her misafir için pasaport ya da kimlik kartı getirin: Türkiye\'de oteller misafirleri kimlikle kayıt eder.'),
    t('Giriş ve çıkış saatini otel belirler. Saat siparişte yazmıyorsa destek talebiyle sorabilirsiniz.'),
  ];
}

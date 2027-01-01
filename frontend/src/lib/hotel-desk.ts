/** Twin of mobile/src/features/orders/hotelDesk.ts, keep both identical below this comment. */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/**
 * i7-3 "At the hotel desk": what a guest brings to the reception of a paid hotel item. Only facts Waylo has: the QR
 * and the short code of the voucher, an identity document for every guest (hotels in Türkiye register guests with an
 * identity document, Law 1774), and the hotel's own arrival facts (D149) or, without them, that the hotel sets the times.
 */
export const HOTEL_DESK_TITLE = 'Otel resepsiyonunda';

/** z8 (hog 01.01.2027): a calm line, the hotel's rule and not Waylo's; before paying and at the desk. */
export const HOTEL_MINOR_GUEST_TEXT = '18 yaşından küçük bir misafir yanında bir yetişkin olmadan kalacaksa otel velisinin izin belgesini isteyebilir. Bu otelin kuralıdır: ödemeden önce özel istekle otele sorun.';

/** arrival: the hotel's own arrival lines (D149 arrivalLines); they replace the general check-in sentence. */
export function hotelDeskLines(hasShortCode: boolean, t: TFn = fill, arrival?: readonly string[] | null): string[] {
  const general = [
    hasShortCode
      ? t('Bu karekodu gösterin. Okunmazsa kısa kodu söyleyin.')
      : t('Bu karekodu gösterin.'),
    t('Her misafir için pasaport ya da kimlik kartı getirin: Türkiye\'de oteller misafirleri kimlikle kayıt eder.'),
    t(HOTEL_MINOR_GUEST_TEXT),
  ];
  return [...general, ...(arrival && arrival.length ? arrival : [t('Giriş ve çıkış saatini otel belirler. Saat siparişte yazmıyorsa destek talebiyle sorabilirsiniz.')])];
}

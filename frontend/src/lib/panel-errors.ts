/**
 * Server validation messages look like "stops[2].departureOffsetMinutes: must be ...". A person never sees the field
 * name: known fields get a Turkish label, stop fields name the stop, unknown ones keep only the text after the colon.
 */
const FIELD_LABEL: Record<string, string> = {
  plateNumber: 'Plaka',
  seatCount: 'Koltuk sayısı',
  code: 'Plan kodu',
  name: 'Ad',
  city: 'Şehir',
  address: 'Adres',
  phone: 'Telefon',
  email: 'E-posta',
  openTime: 'Açılış saati',
  closeTime: 'Kapanış saati',
  departureTime: 'Kalkış saati',
  validFrom: 'Başlangıç tarihi',
  validTo: 'Bitiş tarihi',
  horizonDays: 'Kaç gün ileri',
  maxAdults: 'Yetişkin sayısı',
  maxChildren: 'Çocuk sayısı',
  maxOccupancy: 'Maksimum kapasite',
  sizeSqm: 'Boyut',
};

const FIELD_ERROR = /^\s*([A-Za-z_][\w]*(?:\[\d+\])?(?:\.[A-Za-z_][\w]*(?:\[\d+\])?)*)\s*:\s*([\s\S]+)$/;

export function friendlyFieldError(message: string): string {
  const m = FIELD_ERROR.exec(message);
  if (!m) return message;
  const [, path, text] = m;
  const stop = /^stops\[(\d+)\]/.exec(path);
  if (stop) return `${Number(stop[1]) + 1}. durak: saatleri kontrol edin.`;
  if (/^fares\[/.test(path)) return 'Fiyat tablosunu kontrol edin.';
  const label = FIELD_LABEL[path];
  return label ? `${label}: ${text}` : text;
}

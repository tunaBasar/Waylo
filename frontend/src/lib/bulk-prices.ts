/**
 * "Toplu fiyat" (D123 4.2): pure helpers, no network (calls in bulk-prices-api.ts).
 * Changes existing prices of several hotels at once; every change can be undone as a whole while nobody changed the
 * same nights since.
 */

export type BulkAction = 'SET' | 'PERCENT_UP' | 'PERCENT_DOWN' | 'AMOUNT_UP' | 'AMOUNT_DOWN';

export const BULK_ACTION_LABEL: Record<BulkAction, string> = {
  SET: 'Fiyatı şuna eşitle',
  PERCENT_UP: 'Yüzde artır',
  PERCENT_DOWN: 'Yüzde azalt',
  AMOUNT_UP: 'Tutar ekle',
  AMOUNT_DOWN: 'Tutar düş',
};

export const BULK_ROUNDINGS = [0, 1, 5, 10, 50] as const;

export const ROUNDING_LABEL: Record<number, string> = {
  0: 'Yuvarlama yok',
  1: "1'e yuvarla",
  5: "5'e yuvarla",
  10: "10'a yuvarla",
  50: "50'ye yuvarla",
};

/** ISO weekday numbers 1 (Pazartesi) .. 7 (Pazar), in the order shown. */
export const WEEKDAYS: { iso: number; short: string; long: string }[] = [
  { iso: 1, short: 'Pzt', long: 'Pazartesi' },
  { iso: 2, short: 'Sal', long: 'Salı' },
  { iso: 3, short: 'Çar', long: 'Çarşamba' },
  { iso: 4, short: 'Per', long: 'Perşembe' },
  { iso: 5, short: 'Cum', long: 'Cuma' },
  { iso: 6, short: 'Cmt', long: 'Cumartesi' },
  { iso: 7, short: 'Paz', long: 'Pazar' },
];

export interface BulkPriceRequest {
  hotelIds: string[];
  roomTypeIds: string[];
  ratePlanIds: string[];
  from: string;
  to: string;
  weekdays: number[];
  action: BulkAction;
  value: number;
  rounding: number;
}

export interface BulkWarning { code: string; message: string }

export interface BulkPricePreview {
  nights: number;
  rows: number;
  unchanged: number;
  oldMin: number | null;
  oldMax: number | null;
  newMin: number | null;
  newMax: number | null;
  currencies: string[];
  warnings: BulkWarning[];
  applicable: boolean;
}

export interface BulkPriceOperation {
  id: string;
  actorUserId: string;
  action: BulkAction;
  value: number;
  rounding: number;
  from: string;
  to: string;
  weekdays: number[];
  hotelIds: string[];
  changedRows: number;
  createdAt: string;
  undoneAt: string | null;
}

export interface ChangedNight { hotelId: string; roomTypeId: string; ratePlanId: string; stayDate: string }

const WARNING_TEXT: Record<string, string> = {
  NO_PRICES: 'Bu seçimde fiyatı girilmiş gece yok. Toplu fiyat yalnızca var olan fiyatları değiştirir.',
  TOO_MANY: 'Seçim çok büyük. Tarih aralığını veya otel sayısını azaltın.',
  BELOW_ONE: "Bazı yeni fiyatlar 1'in altına düşüyor. Bu işlem uygulanamaz.",
  TOO_HIGH: 'Bazı yeni fiyatlar izin verilen en yüksek tutarı aşıyor. Bu işlem uygulanamaz.',
  NO_CHANGE: 'Bu işlem hiçbir fiyatı değiştirmiyor.',
  BIG_CHANGE: "Bazı fiyatlar %50'den fazla değişiyor. Değerleri kontrol edin.",
  MIXED_CURRENCY: 'Seçilen oteller farklı para birimleri kullanıyor. Tutar işlemi her otelin kendi para biriminde uygulanır.',
};

export function warningText(w: BulkWarning): string {
  if (w.code === 'BIG_CHANGE') {
    const n = /^(\d+)/.exec(w.message)?.[1];
    if (n) return `${n} fiyat %50'den fazla değişiyor. Değerleri kontrol edin.`;
  }
  return WARNING_TEXT[w.code] ?? 'Bu işlem için bir uyarı var. Değerleri kontrol edin.';
}

/** "1.250,50" style amounts typed by the partner. null when not a positive number. */
export function parseBulkValue(raw: string): number | null {
  const s = raw.trim().replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

export type BulkField = 'hotels' | 'from' | 'to' | 'weekdays' | 'value';

export function bulkFormErrors(f: { hotelIds: string[]; from: string; to: string; weekdays: number[]; action: BulkAction; value: string },
                               today: string): Partial<Record<BulkField, string>> {
  const e: Partial<Record<BulkField, string>> = {};
  if (f.hotelIds.length === 0) e.hotels = 'En az bir otel seçin.';
  if (!f.from) e.from = 'Başlangıç tarihini seçin.';
  else if (f.from < today) e.from = 'Başlangıç geçmişte olamaz.';
  if (!f.to) e.to = 'Bitiş tarihini seçin.';
  else if (f.from && f.to < f.from) e.to = 'Bitiş, başlangıçtan önce olamaz.';
  else if (f.from && daySpan(f.from, f.to) > 366) e.to = 'En fazla 366 gün seçilebilir.';
  if (f.weekdays.length === 0) e.weekdays = 'En az bir gün seçin.';
  const v = parseBulkValue(f.value);
  if (v == null) e.value = 'Sıfırdan büyük bir değer girin (örn. 10 veya 1.250,50).';
  else if (f.action === 'PERCENT_DOWN' && v >= 100) e.value = "Yüzde azaltma 100'ün altında olmalı.";
  else if (f.action === 'PERCENT_UP' && v > 1000) e.value = 'Yüzde artırma en fazla 1000 olabilir.';
  return e;
}

function daySpan(from: string, to: string): number {
  const u = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((u(to) - u(from)) / 86_400_000) + 1;
}

const money = (n: number | null) => n == null ? '-' : n.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** "950 - 1.200" */
export function rangeText(min: number | null, max: number | null): string {
  if (min == null || max == null) return '-';
  return min === max ? money(min) : `${money(min)} - ${money(max)}`;
}

/** "%10 artış, 50'ye yuvarla" */
export function operationText(op: Pick<BulkPriceOperation, 'action' | 'value' | 'rounding'>): string {
  const v = money(op.value);
  const what = {
    SET: `Fiyat ${v} yapıldı`,
    PERCENT_UP: `%${v} artış`,
    PERCENT_DOWN: `%${v} indirim`,
    AMOUNT_UP: `${v} eklendi`,
    AMOUNT_DOWN: `${v} düşüldü`,
  }[op.action];
  return op.rounding > 0 ? `${what}, ${ROUNDING_LABEL[op.rounding].toLocaleLowerCase('tr-TR')}` : what;
}

/** Undo refused: names the nights (dd.MM.yyyy, at most 10, then "ve N gece daha"). */
export function changedNightsText(nights: ChangedNight[], hotelName: (id: string) => string): string {
  const tr = (iso: string) => iso.split('-').reverse().join('.');
  const parts = nights.slice(0, 10).map(n => `${hotelName(n.hotelId)} ${tr(n.stayDate)}`);
  const more = nights.length > 10 ? ` ve ${nights.length - 10} gece daha` : '';
  return `Geri alınamadı: şu geceler bu işlemden sonra yeniden değiştirildi: ${parts.join(', ')}${more}. Hiçbir fiyat değiştirilmedi.`;
}

export function weekdaysText(days: number[]): string {
  if (days.length === 7) return 'Her gün';
  return WEEKDAYS.filter(d => days.includes(d.iso)).map(d => d.short).join(', ');
}

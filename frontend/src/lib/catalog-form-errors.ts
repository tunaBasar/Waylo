/**
 * Server answers of the partner room type and rate plan forms as Turkish sentences, each with the field it points at
 * (the form marks that field, announces the sentence and moves the focus there). Import-free so node tests can load it;
 * `err` is anything with an optional `status`, `code` and `message` (ApiError). Anything else gives `fallback`.
 */
export interface CatalogProblem { text: string; field: CatalogField | null }
export type CatalogField = 'code' | 'name' | 'description' | 'maxAdults' | 'maxChildren' | 'maxOccupancy' | 'sizeSqm' | 'mealPlan' | 'cancellationPolicy' | 'freeCancellationDaysBefore';
export type CatalogKind = 'room' | 'rate';

export const CODE_USED_TEXT = 'Bu kod bu otelde zaten kullanılıyor. Başka bir kod seçin.';
const CODE_TEXT = 'Kod: A-Z, 0-9 ve _ kullanın (2-30 karakter).';
const DAYS_TEXT = 'Ücretsiz iptal günü 0 ile 365 arasında olmalı.';
const FIELD_TEXT: Record<Exclude<CatalogField, 'name'>, string> = {
  code: CODE_TEXT,
  description: 'Açıklama en fazla 2000 karakter olabilir.',
  maxAdults: 'Yetişkin sayısı 1 ile 20 arasında olmalı.',
  maxChildren: 'Çocuk sayısı 0 ile 10 arasında olmalı.',
  maxOccupancy: 'Maksimum kapasite 1 ile 30 arasında olmalı.',
  sizeSqm: 'Boyut 1 ile 2000 m2 arasında olmalı.',
  mealPlan: 'Yemek düzenini seçin.',
  cancellationPolicy: 'İptal koşulunu seçin.',
  freeCancellationDaysBefore: DAYS_TEXT,
};
const FIELDS = new Set<string>(['code', 'name', ...Object.keys(FIELD_TEXT)]);

const nameText = (kind: CatalogKind, message: string): string => {
  const noun = kind === 'room' ? 'Oda adı' : 'Ad';
  return /at most|too long/i.test(message) ? `${noun} en fazla 120 karakter olabilir.` : `${noun} gerekli.`;
};

export function catalogFormError(kind: CatalogKind, err: unknown, fallback: string): CatalogProblem {
  const e = (err && typeof err === 'object' ? err : {}) as { status?: number; code?: string | null; message?: string };
  const message = e.message ?? '';
  if (e.status === 403) return { text: 'Bu işlem için yetkiniz yok.', field: null };
  if (e.status === 409 && /already exists with code/i.test(message)) return { text: CODE_USED_TEXT, field: 'code' };
  if (e.code === 'OCCUPANCY_RULE' || /maxOccupancy must be between/i.test(message)) {
    const m = /\((\d+)\)[^(]*\((\d+)\)/.exec(message);
    return {
      text: m ? `Maksimum kapasite en az ${m[1]} (yetişkin sayısı) ve en fazla ${m[2]} (yetişkin ve çocuk toplamı) olmalı.` : 'Maksimum kapasite, yetişkin sayısı ile yetişkin ve çocuk toplamı arasında olmalı.',
      field: 'maxOccupancy',
    };
  }
  if (e.code === 'CANCELLATION_RULE') {
    return /NON_REFUNDABLE/.test(message)
      ? { text: 'İade edilmez planda ücretsiz iptal günü boş olmalı.', field: 'freeCancellationDaysBefore' }
      : { text: DAYS_TEXT, field: 'freeCancellationDaysBefore' };
  }
  if (e.code === 'LIMIT_REACHED') {
    const n = /(\d+)/.exec(message)?.[1] ?? '50';
    return { text: `Bir otelde en fazla ${n} ${kind === 'room' ? 'oda tipi' : 'fiyat seçeneği'} tanımlanabilir.`, field: null };
  }
  // "maxAdults: Max adults must be at least 1" (first wrong field of a validation answer)
  const v = /^\s*([A-Za-z]\w*)\s*:\s*([\s\S]+)$/.exec(message);
  if (v && FIELDS.has(v[1])) {
    const field = v[1] as CatalogField;
    return { text: field === 'name' ? nameText(kind, v[2]) : FIELD_TEXT[field], field };
  }
  return { text: fallback, field: null };
}

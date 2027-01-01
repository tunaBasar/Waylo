/**
 * DECISIONS-3112 section 1: car return (company records it, the money opens then). Pure helpers, no React, no transport,
 * so node --test can load it. Twin of mobile/src/features/orders/car-return.ts (same names and behaviour).
 */
import { trT, type TFn } from './i18n';

export type ReturnPhase = 'TO_PICK_UP' | 'ON_RENT' | 'RETURN_PENDING' | 'COMPLETED' | 'CANCELLED';
export type ReturnCondition = 'NO_DAMAGE' | 'DAMAGE';
export type ChargeType = 'LATE' | 'KM' | 'FUEL' | 'DAMAGE' | 'CLEANING' | 'OTHER';
export type CarMoneyState = 'HELD_UNTIL_RETURN' | 'RELEASING' | 'RELEASED' | 'REFUNDED' | 'CANCELLED';

export interface ReturnCharge { type: ChargeType; amount: number; note?: string | null }

export interface ReturnView {
  rentalId: string;
  version: number;
  returnedAt: string;
  pickupOdometer: number | null;
  returnOdometer: number | null;
  pickupFuel: number | null;
  returnFuel: number | null;
  condition: ReturnCondition;
  note: string | null;
  charges: ReturnCharge[];
  chargesTotal: number;
  currency: string;
  photoIds: string[];
  recordedAt: string;
  byOperations: boolean;
  operationsReason: string | null;
  firstRecordedAt: string | null;
  correctableUntil: string | null;
  chargesNotice: string;
}

export interface RentalFacts {
  rentalId: string;
  pickupAt: string;
  returnAt: string;
  pickedUpAt: string | null;
  pickupOdometer: number | null;
  pickupFuel: number | null;
  allowedKm: number | null;
  extraKmFee: number | null;
  currency: string;
  phase: ReturnPhase;
  moneyNotice: string | null;
  /** Car return lane 2 (B, A, D, E); missing on an older server. */
  orderId?: string | null;
  pickupPhotoIds?: string[];
  lastDayRate?: number | null;
  depositAmount?: number | null;
  depositNotice?: string | null;
}

export interface ReturnDetail { current: ReturnView | null; versions: ReturnView[]; facts: RentalFacts }

export interface RentalState { rentalId: string; phase: ReturnPhase; pickedUpAt: string | null; returnRecordedAt: string | null; overdue: boolean }

export interface CarMoney {
  orderItemId: string;
  orderId: string;
  rentalId: string;
  pickedUpAt: string | null;
  returnRecordedAt: string | null;
  returnReleasedAt: string | null;
  state: CarMoneyState;
}

export const CHARGES_NOTICE = 'Bu tutarları Waylo tahsil etmez, depozitonuzdan firma düşer.';
export const PICKUP_NOTICE = 'Araç teslim edildi. Ödemeniz, aracın dönüşü kaydedilince size aktarılır.';
export const OBJECTION_TOPIC = 'Araç iadesi ve hasar';
export const MAX_RETURN_PHOTOS = 8;

/** Partner tabs of /partner/car/rentals, in screen order. */
export const RETURN_TABS: { phase: ReturnPhase; label: string }[] = [
  { phase: 'TO_PICK_UP', label: 'Teslim edilecek' },
  { phase: 'ON_RENT', label: 'Kirada' },
  { phase: 'RETURN_PENDING', label: 'Dönüş onayı bekliyor' },
  { phase: 'COMPLETED', label: 'Tamamlanan' },
  // live run 31.12: cancelled rentals have their own tab and never count as completed
  { phase: 'CANCELLED', label: 'İptal edilenler' },
];

export const CHARGE_LABEL: Record<ChargeType, string> = {
  LATE: 'Geç iade',
  KM: 'Ek kilometre',
  FUEL: 'Yakıt farkı',
  DAMAGE: 'Hasar',
  CLEANING: 'Temizlik',
  OTHER: 'Diğer',
};

export const CONDITION_LABEL: Record<ReturnCondition, string> = {
  NO_DAMAGE: 'Hasarsız',
  DAMAGE: 'Hasarlı',
};

export const MONEY_LABEL: Record<CarMoneyState, string> = {
  HELD_UNTIL_RETURN: 'Ödeme araç dönüşüne kadar bekler',
  RELEASING: 'Ödeme firmaya aktarılıyor',
  RELEASED: 'Ödeme firmaya aktarıldı',
  REFUNDED: 'İade edildi',
  CANCELLED: 'İptal edildi',
};

/** Earnings row label of a car item whose escrow is still held: its money opens with the return record (1.7). */
export function carEarningLabel(vertical: string | null | undefined, escrowState: string | null | undefined): string | null {
  return vertical === 'CAR' && escrowState === 'HELD' ? MONEY_LABEL.HELD_UNTIL_RETURN : null;
}

/**
 * s2-3 (01.01.2027): the one wording of where a partner's money stands, from payment-service's earnings row. Kazançlar and
 * the car rentals list both use it, so the two pages never say different things about one order. escrowLabels is
 * ESCROW_STATE_LABEL of lib/partner (passed in to keep this file free of transport imports).
 */
export function earningStateLabel(vertical: string, escrowState: string, escrowLabels: Record<string, string>): string {
  return carEarningLabel(vertical, escrowState) ?? escrowLabels[escrowState] ?? escrowState;
}

/** Payment's label per order id (CAR rows with an order id only). */
export function carPaymentLabels(rows: { vertical: string; escrowState: string; orderId?: string | null }[],
  escrowLabels: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rows) {
    if (r.vertical === 'CAR' && r.orderId) out[r.orderId] = earningStateLabel(r.vertical, r.escrowState, escrowLabels);
  }
  return out;
}

/** today minus 365 days (YYYY-MM-DD): with today the 366 days payment-service allows in one earnings request. */
export function yearAgo(today: string): string {
  const [y, m, d] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 365)).toISOString().slice(0, 10);
}

const FUEL_STEPS = ['Boş', '1/8', '1/4', '3/8', '1/2', '5/8', '3/4', '7/8', 'Dolu'];

/** Fuel in eighths: "Boş", "1/8", "1/4" ... "7/8", "Dolu" (Boş and Dolu through t for the customer). */
export function fuelLabel(eighths: number | null | undefined, t: TFn = trT): string {
  if (eighths == null || !Number.isInteger(eighths) || eighths < 0 || eighths > 8) return '';
  if (eighths === 0) return t('Boş');
  if (eighths === 8) {
    // "Dolu" is "Booked" elsewhere in the dictionary; the tank has its own key, the Turkish button stays "Dolu"
    const full = t('Depo dolu');
    return full === 'Depo dolu' ? 'Dolu' : full;
  }
  return FUEL_STEPS[eighths];
}

/** Customer texts of the record (DECISIONS-3112 9): condition and charge type through t, Turkish unchanged. */
export function conditionText(c: ReturnCondition, t: TFn = trT): string {
  return t(CONDITION_LABEL[c]);
}

export function chargeText(type: ChargeType, t: TFn = trT): string {
  return t(CHARGE_LABEL[type]);
}

/** Driven km and the km over the allowance; null when an odometer value is missing. */
export function kmSummary(pickupOdometer: number | null | undefined, returnOdometer: number | null | undefined,
  allowedKm: number | null | undefined): { driven: number; extra: number } | null {
  if (pickupOdometer == null || returnOdometer == null || returnOdometer < pickupOdometer) return null;
  const driven = returnOdometer - pickupOdometer;
  const extra = allowedKm == null ? 0 : Math.max(0, driven - allowedKm);
  return { driven, extra };
}

/** Extra km fee in kuruş-safe rounding (2 decimals); 0 without a fee or extra km. */
export function extraKmAmount(extraKm: number, feePerKm: number | null | undefined): number {
  if (!feePerKm || extraKm <= 0) return 0;
  return Math.round(extraKm * feePerKm * 100) / 100;
}

export function chargesTotal(charges: ReturnCharge[]): number {
  return Math.round(charges.reduce((s, c) => s + (Number.isFinite(c.amount) ? c.amount : 0), 0) * 100) / 100;
}

export interface ReturnFormValues {
  returnedAt: string;
  condition: ReturnCondition | '';
  note: string;
  photoCount: number;
  pickupOdometer: string;
  returnOdometer: string;
  charges: { type: ChargeType | ''; amount: string; note: string }[];
}

/** Field errors of the "Dönüşü kaydet" form, keyed by field name; empty when it can be sent. */
export function returnFormErrors(v: ReturnFormValues, now: Date = new Date()): Record<string, string> {
  const e: Record<string, string> = {};
  const at = v.returnedAt ? new Date(v.returnedAt) : null;
  if (!at || Number.isNaN(at.getTime())) e.returnedAt = 'Dönüş zamanını girin.';
  else if (at.getTime() > now.getTime() + 5 * 60_000) e.returnedAt = 'Dönüş zamanı ileri bir tarih olamaz.';
  if (!v.condition) e.condition = 'Aracın durumunu seçin.';
  if (v.condition === 'DAMAGE') {
    if (!v.note.trim()) e.note = 'Hasarı açıklayın.';
    if (v.photoCount < 1) e.photos = 'Hasar için en az bir fotoğraf ekleyin.';
  }
  if (v.photoCount > MAX_RETURN_PHOTOS) e.photos = 'En fazla 8 fotoğraf ekleyebilirsiniz.';
  const start = v.pickupOdometer.trim() === '' ? null : Number(v.pickupOdometer);
  const end = v.returnOdometer.trim() === '' ? null : Number(v.returnOdometer);
  if (start != null && (!Number.isInteger(start) || start < 0)) e.pickupOdometer = 'Kilometre 0 veya daha büyük olmalı.';
  if (end != null && (!Number.isInteger(end) || end < 0)) e.returnOdometer = 'Kilometre 0 veya daha büyük olmalı.';
  else if (start != null && end != null && end < start) e.returnOdometer = 'Dönüş kilometresi teslim kilometresinden küçük olamaz.';
  v.charges.forEach((c, i) => {
    if (!c.type) e[`charges.${i}.type`] = 'Ek tutarın türünü seçin.';
    const n = Number(c.amount.replace(',', '.'));
    if (!c.amount.trim() || !Number.isFinite(n) || n <= 0) e[`charges.${i}.amount`] = "Ek tutar 0'dan büyük olmalı.";
    if (c.type === 'OTHER' && !c.note.trim()) e[`charges.${i}.note`] = 'Diğer ek tutar için açıklama yazın.';
  });
  return e;
}

/** Whether the company can still correct the record (24 hours after the first version). */
export function correctable(detail: ReturnDetail | null, now: Date = new Date()): boolean {
  const until = detail?.current?.correctableUntil;
  return !!until && new Date(until).getTime() > now.getTime();
}

/** Turkish texts of the backend codes of this flow (form and scan errors). */
export function returnErrorText(code: string | null | undefined): string | null {
  switch (code) {
    case 'RENTAL_PICKED_UP': return 'Araç teslim alındı, kiralama iptal edilemez.';
    case 'RENTAL_NOT_PICKED_UP': return 'Araç henüz teslim edilmedi.';
    case 'RENTAL_NOT_CONFIRMED': return 'Bu kiralama teslim edilemez.';
    case 'RENTAL_NOT_RETURNABLE': return 'Bu kiralamanın dönüşü kaydedilemez.';
    case 'RETURN_CORRECTION_CLOSED': return 'Dönüş kaydı 24 saat içinde düzeltilebilir. Bu süre doldu.';
    case 'RETURN_ALREADY_RECORDED': return 'Bu kiralamanın dönüşü zaten kaydedildi.';
    case 'DAMAGE_PHOTO_REQUIRED': return 'Hasar için en az bir fotoğraf ekleyin.';
    case 'DAMAGE_NOTE_REQUIRED': return 'Hasarı açıklayın.';
    case 'REASON_REQUIRED': return 'Lütfen bir gerekçe yazın.';
    case 'PICKUP_PHOTOS_CLOSED': return 'Dönüş kaydedildi, teslim fotoğrafı eklenemez.';
    case 'TOO_MANY_PHOTOS': return 'En fazla 8 fotoğraf ekleyebilirsiniz.';
    default: return null;
  }
}


// z2 (partner desk only, not in the app twin)
/**
 * z2 01.01.2027: what the desk tells the customer about the deposit after the return. The company holds it (Waylo does
 * not), so the sentence is about the company's own refund. Null without a deposit amount.
 */
export function depositAfterReturnText(deposit: number | null | undefined, charges: number, fmt: (n: number) => string,
  t: TFn = trT): string | null {
  if (deposit == null || !Number.isFinite(deposit) || deposit <= 0) return null;
  if (charges <= 0) return t('Ek tutar yok: {deposit} depozitonun tamamı müşteriye iade edilir.', { deposit: fmt(deposit) });
  if (charges <= deposit) return t('{deposit} depozito, {charges} kesinti, {rest} müşteriye kalır.', { deposit: fmt(deposit), charges: fmt(charges), rest: fmt(deposit - charges) });
  return t('Ek tutar depozitoyu {over} aşıyor: depozitonun tamamı tutulur, fark müşteriden ayrıca alınır.', { over: fmt(charges - deposit) });
}

/** z2: the saved note. The old "Ödemeniz açılıyor" did not say whose payment; this is the Waylo order payment. */
export const RETURN_SAVED_MONEY_TEXT = 'Müşterinin Waylo ödemesi firmanıza aktarılmak üzere açıldı. Depozito ve ek tutarlar bundan ayrıdır.';

/** z2-2: the success message says in words what was saved. */
export function returnSavedText(r: { condition?: string | null; chargesTotal?: number | null; charges?: readonly unknown[] | null; photoIds?: readonly unknown[] | null } | null | undefined,
  fmt: (n: number) => string, t: TFn = trT): string {
  if (!r) return t('Dönüş kaydedildi.');
  const parts = [r.condition === 'DAMAGE' ? t('hasarlı') : t('hasarsız'),
    (r.charges?.length ?? 0) > 0 && (r.chargesTotal ?? 0) > 0 ? t('{amount} ek tutar', { amount: fmt(r.chargesTotal ?? 0) }) : t('ek tutar yok'),
    (r.photoIds?.length ?? 0) > 0 ? t('{count} fotoğraf', { count: r.photoIds?.length ?? 0 }) : ''].filter(Boolean);
  return t('Dönüş kaydedildi: {what}.', { what: parts.join(', ') });
}


// ---- car return lane 2 (01.01.2027) ----

/** E: who holds the deposit, as the code does it (same sentence as the server's RentalFacts.depositNotice). */
export const DEPOSIT_NOTICE = 'Depozitoyu kiralama firması teslimde alır. Waylo depozitoyu tutmaz ve ek tutarları tahsil etmez.';
export const MAX_PICKUP_PHOTOS = 8;

/** D: minutes the car came back after the planned return, null when on time (or a value is missing). */
export function lateMinutes(plannedReturnAt: string | null | undefined, returnedAt: string | null | undefined): number | null {
  if (!plannedReturnAt || !returnedAt) return null;
  const late = Math.floor((new Date(returnedAt).getTime() - new Date(plannedReturnAt).getTime()) / 60_000);
  return Number.isFinite(late) && late > 0 ? late : null;
}

/** "3 saat 20 dakika geç", "45 dakika geç", "2 gün 1 saat geç". */
export function lateText(minutes: number, t: TFn = trT): string {
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  const parts: string[] = [];
  if (d > 0) parts.push(t('{count} gün', { count: d }));
  if (h > 0) parts.push(t('{count} saat', { count: h }));
  if (m > 0 && d === 0) parts.push(t('{count} dakika', { count: m }));
  return t('{time} geç', { time: parts.join(' ') });
}

/** D: "Teslimde dolu, dönüşte 1/2." when less fuel came back than went out, else null. */
export function fuelShortText(pickupFuel: number | null | undefined, returnFuel: number | null | undefined, t: TFn = trT): string | null {
  if (pickupFuel == null || returnFuel == null || returnFuel >= pickupFuel) return null;
  return t('Teslimde {pickup}, dönüşte {back}.', { pickup: fuelLabel(pickupFuel, t).toLocaleLowerCase('tr-TR'), back: fuelLabel(returnFuel, t).toLocaleLowerCase('tr-TR') });
}

/** C: the customer's word for a confirmed rental after the handover: "Araçta", then "Tamamlandı" once the return is recorded. */
export function rentalStageLabel(r: { status?: string | null; pickedUpAt?: string | null; returnRecorded?: boolean | null }): string | null {
  if (r.status !== 'CONFIRMED') return null;
  if (r.returnRecorded) return 'Tamamlandı';
  if (r.pickedUpAt) return 'Araçta';
  return null;
}

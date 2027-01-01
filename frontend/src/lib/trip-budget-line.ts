/**
 * z4 (nurse, second round): the total budget typed in "Tarihim ve bütçem belli" travels with the plan (same device,
 * same storage as the plan) and the cart and the plan's Bütçe tab compare it with their total. A note only, never a block.
 * Pure, no imports: twin of mobile/src/features/plan/budgetLine.ts.
 */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export const BUDGET_ADD_TEXT = 'Bütçe ekle';
export const BUDGET_CHANGE_TEXT = 'Bütçeyi değiştir';
export const BUDGET_REMOVE_TEXT = 'Bütçeyi kaldır';
export const BUDGET_SAVE_TEXT = 'Kaydet';
export const BUDGET_CANCEL_TEXT = 'Vazgeç';
export const BUDGET_FIELD_TEXT = 'Toplam bütçe (TL, herkes için, vergiler dahil)';
export const BUDGET_MAX = 10_000_000;

/** A whole TL amount from the field or the storage ("6.000" → 6000), null when empty or out of range. */
export function parseBudget(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/\D/g, '')) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= BUDGET_MAX ? n : null;
}

/**
 * "Bütçeniz ₺6.000, ₺5.400 üstündesiniz." or "Bütçeniz ₺6.000, ₺600 kaldı.". Without a TL total (empty cart, other
 * currency) only the budget is named: comparing other currencies would need a rate the customer never saw.
 */
export function budgetLine(budget: number, total: { amount: number; currency: string } | null | undefined,
  fmt: (amount: number) => string, t: TFn = trT): { text: string; over: boolean } {
  const b = fmt(budget);
  if (!total || total.currency !== 'TRY') return { text: t('Bütçeniz {budget}.', { budget: b }), over: false };
  const diff = Math.round((total.amount - budget) * 100) / 100;
  return diff > 0
    ? { text: t('Bütçeniz {budget}, {amount} üstündesiniz.', { budget: b, amount: fmt(diff) }), over: true }
    : { text: t('Bütçeniz {budget}, {amount} kaldı.', { budget: b, amount: fmt(Math.round((budget - total.amount) * 100) / 100 || 0) }), over: false };
}

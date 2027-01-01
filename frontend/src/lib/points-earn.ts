/**
 * Points a buyer reads before and after paying (TOUR-TRUST-CONTRACT 7, y9). Pure and import-free; twin of
 * mobile/src/features/loyalty/pointsEarn.ts (same names and behaviour).
 * The rule of the code (crm LoyaltyService, LOYALTY-CONTRACT 2): floor(TL paid for the item) x points-per-try, credited
 * once per item when the service is used (REDEEMED); 100 points = 1 TL. points-per-try is 1 (crm application.yml).
 */
export type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;

export const POINTS_PER_TRY = 1;
export const POINTS_PER_TL_OFF = 100;
/** Points are spent in steps of 100 (LOYALTY-CONTRACT 3.1), so the checkout box opens from 100 points. */
export const MIN_SPEND_POINTS = 100;

const int = (n: number, locale: string) => n.toLocaleString(locale);
const tl = (n: number, locale: string) => n.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Points one paid TL amount earns. */
export function earnPoints(paidTry: number): number {
  return paidTry > 0 ? Math.floor(paidTry) * POINTS_PER_TRY : 0;
}

/** "Bu siparişten 10.799 puan kazanırsınız (107,99 TL değerinde), hizmeti kullandığınızda hesabınıza eklenir." */
export function earnLine(t: TFn, points: number, locale = 'tr-TR'): string | null {
  if (!(points > 0)) return null;
  return t('Bu siparişten {count} puan kazanırsınız ({amount} TL değerinde), hizmeti kullandığınızda hesabınıza eklenir.',
    { count: int(points, locale), amount: tl(points / POINTS_PER_TL_OFF, locale) });
}

/** Why "Puanlarımı kullan" is not shown: fewer than 100 points. */
export function spendHiddenLine(t: TFn, balance: number, locale = 'tr-TR'): string {
  return t('Puanla ödeme, en az {min} puanınız olduğunda burada açılır. Şu anki bakiyeniz {count} puan.',
    { min: int(MIN_SPEND_POINTS, locale), count: int(Math.max(0, Math.floor(balance)), locale) });
}

export interface EarnOrderItem { netAmount?: number | null; subtotal: number; cancelOutcome?: string | null }
export interface EarnOrder { id: string; status: string; currency: string; items?: EarnOrderItem[] | null }
export interface EarnEntry { type: string; points: number; orderId: string | null }

/** Points a paid order will still earn: its items not cancelled, minus what the ledger already credited for it. */
export function pendingForOrder(o: EarnOrder, history: readonly EarnEntry[]): number {
  if (o.status !== 'CONFIRMED' || o.currency !== 'TRY') return 0;
  const total = (o.items ?? []).filter(i => !i.cancelOutcome).reduce((s, i) => s + earnPoints(i.netAmount ?? i.subtotal), 0);
  const earned = history.filter(e => e.type === 'EARN' && e.orderId === o.id).reduce((s, e) => s + e.points, 0);
  return Math.max(0, total - earned);
}

/** Account: "Bekleyen puan: 10.799 (hizmet kullanıldığında eklenir)", null when nothing is pending. */
export function pendingLine(t: TFn, orders: readonly EarnOrder[], history: readonly EarnEntry[], locale = 'tr-TR'): string | null {
  const n = orders.reduce((s, o) => s + pendingForOrder(o, history), 0);
  return n > 0 ? t('Bekleyen puan: {count}. Hizmeti kullandığınızda hesabınıza eklenir.', { count: int(n, locale) }) : null;
}

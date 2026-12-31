type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/**
 * LOYALTY-CONTRACT.md 3.1 and 5: point rules and texts shared by checkout, profile and order detail.
 * 100 points = 1,00 TL, spent in steps of 100, at most half of the order total, TRY only. Pure (unit tested).
 */
export const POINTS_PER_TL_OFF = 100;
export const STEP = 100;

export type LoyaltyType = 'EARN' | 'HOLD' | 'COMMIT' | 'RELEASE' | 'RETURN' | 'REVERSAL' | 'ADJUST';

export interface LoyaltyEntry {
  id: string;
  type: LoyaltyType;
  points: number;
  orderId: string | null;
  orderItemId: string | null;
  note: string | null;
  createdAt: string;
}

export interface MyLoyalty {
  earningEnabled: boolean;
  points: number;
  heldPoints: number;
  valueTl: number;
  history: LoyaltyEntry[];
  howItWorks: string[];
}

export interface LoyaltyQuote { balance: number; maxPoints: number; maxDiscount: number; currency: string }

const intFmt = (n: number, locale = 'tr-TR') => n.toLocaleString(locale);
const tl = (v: number, locale = 'tr-TR') => v.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1250 -> 12.5 (TL value, floored to kuruş). */
export function pointsValue(points: number): number {
  return Math.floor(Math.max(0, points)) / POINTS_PER_TL_OFF;
}

/** "1.250 puan = 12,50 TL" */
export function balanceText(points: number, t: TFn = trT, locale = 'tr-TR'): string {
  return t('{count} puan = {amount} TL', { count: intFmt(points, locale), amount: tl(pointsValue(points), locale) });
}

/** Points an order may use: balance and half of the total, both in whole 100-point steps; 0 for non-TRY. */
export function maxUsablePoints(balance: number, orderTotal: number, currency: string): number {
  if (currency !== 'TRY' || !(orderTotal > 0) || !(balance > 0)) return 0;
  const cap = Math.floor((Math.floor((orderTotal / 2) * 100) / 100) * POINTS_PER_TL_OFF);
  const m = Math.min(Math.floor(balance), cap);
  return m - (m % STEP);
}

/** Checkout summary when "Puanlarımı kullan" is on: points used, discount and the new total. */
export function applyPoints(balance: number, orderTotal: number, currency: string, on: boolean) {
  const points = on ? maxUsablePoints(balance, orderTotal, currency) : 0;
  const discount = pointsValue(points);
  return { points, discount, newTotal: Math.round((orderTotal - discount) * 100) / 100 };
}

/** History row text and signed points ("+980", "-1.200"). */
export function entryText(e: LoyaltyEntry, t: TFn = trT): { text: string; delta: string } {
  const sign = e.points > 0 ? '+' : e.points < 0 ? '-' : '';
  const delta = `${sign}${intFmt(Math.abs(e.points))}`;
  switch (e.type) {
    case 'EARN': return { text: t('Kullanılan hizmetten kazanılan puan'), delta };
    case 'HOLD': return { text: t('Siparişte kullanılmak üzere ayrıldı'), delta };
    case 'COMMIT': return { text: t('Siparişte kullanıldı'), delta: e.points === 0 ? '' : delta };
    case 'RELEASE': return { text: t('Sipariş tamamlanmadı, puan geri yüklendi'), delta };
    case 'RETURN': return { text: t('İptal edilen siparişinizin puanı geri yüklendi'), delta };
    case 'REVERSAL': return { text: t('İade edilen hizmetin puanı geri alındı'), delta };
    case 'ADJUST': return { text: e.note ? t('Düzeltme: {note}', { note: e.note }) : t('Düzeltme'), delta };
  }
}

/** One row of the profile history. */
export interface HistoryRow { id: string; createdAt: string; text: string; delta: string }

/**
 * History rows for the profile, newest first as given. A paid order has a HOLD (points set aside) and a COMMIT (the same
 * points spent): the COMMIT moves held points to spent and the balance does not change again, so the two are ONE row
 * "Siparişte kullanıldı" (the HOLD's points, the COMMIT's date). A HOLD alone stays "ayrıldı", HOLD + RELEASE stay two rows
 * (-N, +N), every other type is unchanged. Nothing is parsed out of the note.
 */
export function historyRows(entries: LoyaltyEntry[], t: TFn = trT): HistoryRow[] {
  const holds = new Map<string, LoyaltyEntry[]>();
  const commits = new Map<string, LoyaltyEntry[]>();
  for (const e of [...entries].reverse()) {  // oldest first, so the n-th HOLD of an order pairs with its n-th COMMIT
    if (!e.orderId) continue;
    const into = e.type === 'HOLD' ? holds : e.type === 'COMMIT' ? commits : null;
    if (into) into.set(e.orderId, [...(into.get(e.orderId) ?? []), e]);
  }
  const pairedHold = new Map<string, LoyaltyEntry>();  // COMMIT id -> its HOLD
  const mergedHolds = new Set<string>();
  for (const [orderId, cs] of commits) {
    const hs = holds.get(orderId) ?? [];
    cs.forEach((c, i) => { if (hs[i]) { pairedHold.set(c.id, hs[i]); mergedHolds.add(hs[i].id); } });
  }
  const rows: HistoryRow[] = [];
  for (const e of entries) {
    if (mergedHolds.has(e.id)) continue;
    const hold = pairedHold.get(e.id);
    if (hold) {
      rows.push({ id: e.id, createdAt: e.createdAt, text: t('Siparişte kullanıldı'), delta: e.points !== 0 ? entryText(e, t).delta : entryText(hold, t).delta });
    } else {
      const row = entryText(e, t);
      rows.push({ id: e.id, createdAt: e.createdAt, text: row.text, delta: row.delta });
    }
  }
  return rows;
}

/** Order detail lines: "Bu siparişte 1.250 puan kullanıldı" and, after redemption, "Bu siparişten 980 puan kazandınız". */
export function orderLoyaltyLines(entries: LoyaltyEntry[], t: TFn = trT, locale = 'tr-TR'): string[] {
  const out: string[] = [];
  const hold = entries.find(e => e.type === 'HOLD');
  const released = entries.some(e => e.type === 'RELEASE');
  if (hold && !released) out.push(t('Bu siparişte {count} puan kullanıldı', { count: intFmt(-hold.points, locale) }));
  const earned = entries.filter(e => e.type === 'EARN').reduce((s, e) => s + e.points, 0);
  if (earned > 0) out.push(t('Bu siparişten {count} puan kazandınız', { count: intFmt(earned, locale) }));
  const returned = entries.filter(e => e.type === 'RETURN').reduce((s, e) => s + e.points, 0);
  if (returned > 0) out.push(t('{count} puan hesabınıza geri yüklendi', { count: intFmt(returned, locale) }));
  return out;
}

/** Checkout answer for a refused point use (LOYALTY-CONTRACT 3.1, 8): clear formal text, the server message for codes without one. */
export function loyaltyErrorMessage(code: string | null | undefined, serverMessage?: string | null, t: TFn = trT): string {
  switch (code) {
    case 'LOYALTY_CAP': return t('Puanla, diğer indirimler düşüldükten sonra kalan tutarın en fazla yarısı ödenebilir. Biletinizi indirim kuponu zaten karşılıyorsa puan kullanılamaz. Puan kullanımını kapatıp yeniden deneyin.');
    case 'LOYALTY_INSUFFICIENT': return t('Puan bakiyeniz bu kullanım için yetersiz.');
    case 'LOYALTY_STEP': return t('Puanlar 100 ve katları olarak kullanılabilir.');
    case 'LOYALTY_CURRENCY': return t('Puan yalnızca TL ile ödenen siparişlerde kullanılabilir.');
    default: return serverMessage || t('Puan kullanımı şu an yapılamıyor, puan kullanımını kapatıp yeniden deneyin.');
  }
}

/** Admin adjustment form: non-zero whole number and a reason, else the Turkish error. */
export function adjustmentError(points: string, reason: string): string | null {
  if (!/^[+-]?\d+$/.test(points.trim()) || Number(points) === 0) return 'Puan, 0 dışında bir tam sayı olmalı (örneğin 500 ya da -500).';
  if (!reason.trim()) return 'Gerekçe zorunlu.';
  if (reason.trim().length > 500) return 'Gerekçe en fazla 500 karakter olabilir.';
  return null;
}

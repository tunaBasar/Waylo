/**
 * LOYALTY-CONTRACT.md 3.1 and 5 (mobile copy of web lib/loyalty.ts, same texts): 100 puan = 1,00 TL, 100'lük adımlar,
 * siparişin en fazla yarısı, yalnız TL. Pure (unit tested).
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

const intFmt = (n: number) => n.toLocaleString('tr-TR');
const tl = (v: number) => v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function pointsValue(points: number): number {
  return Math.floor(Math.max(0, points)) / POINTS_PER_TL_OFF;
}

/** "1.250 puan = 12,50 TL" */
export function balanceText(points: number): string {
  return `${intFmt(points)} puan = ${tl(pointsValue(points))} TL`;
}

export function maxUsablePoints(balance: number, orderTotal: number, currency: string): number {
  if (currency !== 'TRY' || !(orderTotal > 0) || !(balance > 0)) return 0;
  const cap = Math.floor((Math.floor((orderTotal / 2) * 100) / 100) * POINTS_PER_TL_OFF);
  const m = Math.min(Math.floor(balance), cap);
  return m - (m % STEP);
}

/** "Puanlarımı kullan" (off by default): points used, discount and the new total. */
export function applyPoints(balance: number, orderTotal: number, currency: string, on: boolean) {
  const points = on ? maxUsablePoints(balance, orderTotal, currency) : 0;
  const discount = pointsValue(points);
  return { points, discount, newTotal: Math.round((orderTotal - discount) * 100) / 100 };
}

export function entryText(e: LoyaltyEntry): { text: string; delta: string } {
  const sign = e.points > 0 ? '+' : e.points < 0 ? '-' : '';
  const delta = `${sign}${intFmt(Math.abs(e.points))}`;
  switch (e.type) {
    case 'EARN': return { text: 'Kullanılan hizmetten kazanılan puan', delta };
    case 'HOLD': return { text: 'Siparişte kullanılmak üzere ayrıldı', delta };
    case 'COMMIT': return { text: 'Siparişte kullanıldı', delta: e.points === 0 ? '' : delta };
    case 'RELEASE': return { text: 'Sipariş tamamlanmadı, puan geri yüklendi', delta };
    case 'RETURN': return { text: 'İptal edilen siparişinizin puanı geri yüklendi', delta };
    case 'REVERSAL': return { text: 'İade edilen hizmetin puanı geri alındı', delta };
    case 'ADJUST': return { text: e.note ? `Düzeltme: ${e.note}` : 'Düzeltme', delta };
  }
}

/** One row of the profile history. */
export interface HistoryRow { id: string; createdAt: string; text: string; delta: string }

/**
 * History rows for the profile (same as web lib/loyalty.ts): a paid order's HOLD + COMMIT are ONE row "Siparişte
 * kullanıldı" (the HOLD's points, the COMMIT's date), a HOLD alone stays "ayrıldı", HOLD + RELEASE stay two rows, every
 * other type is unchanged. Nothing is parsed out of the note.
 */
export function historyRows(entries: LoyaltyEntry[]): HistoryRow[] {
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
      rows.push({ id: e.id, createdAt: e.createdAt, text: 'Siparişte kullanıldı', delta: e.points !== 0 ? entryText(e).delta : entryText(hold).delta });
    } else {
      const t = entryText(e);
      rows.push({ id: e.id, createdAt: e.createdAt, text: t.text, delta: t.delta });
    }
  }
  return rows;
}

export function orderLoyaltyLines(entries: LoyaltyEntry[]): string[] {
  const out: string[] = [];
  const hold = entries.find((e) => e.type === 'HOLD');
  if (hold && !entries.some((e) => e.type === 'RELEASE')) out.push(`Bu siparişte ${intFmt(-hold.points)} puan kullanıldı`);
  const earned = entries.filter((e) => e.type === 'EARN').reduce((s, e) => s + e.points, 0);
  if (earned > 0) out.push(`Bu siparişten ${intFmt(earned)} puan kazandınız`);
  const returned = entries.filter((e) => e.type === 'RETURN').reduce((s, e) => s + e.points, 0);
  if (returned > 0) out.push(`${intFmt(returned)} puan hesabınıza geri yüklendi`);
  return out;
}

/** Checkout answer for a refused point use (LOYALTY-CONTRACT 3.1, 8): clear formal text, the server message for codes without one. */
export function loyaltyErrorMessage(code: string | null | undefined, serverMessage?: string | null): string {
  switch (code) {
    case 'LOYALTY_CAP': return 'Puanla, diğer indirimler düşüldükten sonra kalan tutarın en fazla yarısı ödenebilir. Biletinizi indirim kuponu zaten karşılıyorsa puan kullanılamaz. Puan kullanımını kapatıp yeniden deneyin.';
    case 'LOYALTY_INSUFFICIENT': return 'Puan bakiyeniz bu kullanım için yetersiz.';
    case 'LOYALTY_STEP': return 'Puanlar 100 ve katları olarak kullanılabilir.';
    case 'LOYALTY_CURRENCY': return 'Puan yalnızca TL ile ödenen siparişlerde kullanılabilir.';
    default: return serverMessage || 'Puan kullanımı şu an yapılamıyor, puan kullanımını kapatıp yeniden deneyin.';
  }
}

/**
 * D137 (s1, s6): per booking, when the money arrives and why the net is lower than "price - commission". Pure helpers,
 * the facts are those of the payment code (EscrowService release at the scanned code or the no-show at 12:00 of the
 * check-out day; iyzico pays providerSettledAmount itself, wayloPayableAmount waits as çekilebilir bakiye).
 */
type Num = number | string | null | undefined;
const n = (v: Num) => Number(v ?? 0) || 0;

export interface EarningWhenRow {
  escrowState: string; providerSettledAmount?: Num; wayloPayableAmount?: Num; releasedAt: string | null; orderId?: string | null;
}

/** "Sipariş #1f3280a4" or null for older servers without orderId. */
export function earningOrderText(r: Pick<EarningWhenRow, 'orderId'>): string | null {
  return r.orderId ? `Sipariş #${r.orderId.slice(0, 8)}` : null;
}

/** One line: when this row's net arrives. */
export function earningWhenText(r: EarningWhenRow): string | null {
  if (r.escrowState === 'HELD') return 'Ne zaman: misafirin kodu girişte okutulunca açılır (gelmezse çıkış günü 12:00\'de).';
  if (r.escrowState !== 'RELEASED') return null;
  const provider = n(r.providerSettledAmount);
  const waylo = n(r.wayloPayableAmount);
  if (provider > 0 && waylo > 0) return 'Ne zaman: açıldı; bir kısmını iyzico hesabınıza gönderir, kalanı çekilebilir bakiyede, talep edince gelir.';
  if (provider > 0) return 'Ne zaman: açıldı; iyzico banka hesabınıza gönderir.';
  return 'Ne zaman: açıldı; çekilebilir bakiyede, ödeme talebi verince hesabınıza gelir.';
}

/**
 * s1 item 4, s6 item 2: the order shows "Konaklama vergisi", the earnings "Stopaj (%1)", often the same amount. They are
 * two taxes on the same base (the price without KDV and konaklama vergisi), both 1 % in 2027.
 */
export const STOPAJ_VS_KONAKLAMA =
  'Stopaj (%1) e-ticaret stopajıdır: Waylo payınızdan keser ve sizin adınıza beyan eder. Konaklama vergisi ise fiyatın içindedir, onu siz beyan edersiniz. İkisi de KDV ve konaklama vergisi hariç fiyatın %1\'i olduğu için tutarları aynı görünebilir.';

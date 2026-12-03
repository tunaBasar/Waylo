/** Round trip search "Gidiş-dönüş" (FLIGHT-SUPPLIER-CONTRACT.md section 11): pure helpers. No I/O. */
import type { CartItem } from '@/api';
import { money } from '@/features/format';
import { legCartTotal, type LegOffer } from '@/features/plan/legCart';

export type TripMode = 'oneway' | 'round';

const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/** "8 Aralık" for yyyy-MM-dd, the raw text when malformed. */
function dayMonthLong(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const mo = Number(m[2]);
  return mo >= 1 && mo <= 12 ? `${Number(m[3])} ${MONTHS_TR[mo - 1]}` : iso;
}

/** "Gidiş: IST → AYT, 8 Aralık" / "Dönüş: AYT → IST, 12 Aralık". */
export function legTitle(leg: 'out' | 'back', from: string, to: string, dateIso: string): string {
  return `${leg === 'out' ? 'Gidiş' : 'Dönüş'}: ${from} → ${to}, ${dayMonthLong(dateIso)}`;
}

/** Null when the return date is fine: set, not before the departure date, not in the past (todayIso = Istanbul day). */
export function returnDateError(departIso: string, returnIso: string | null | undefined, todayIso: string): string | null {
  if (!returnIso || !/^\d{4}-\d{2}-\d{2}$/.test(returnIso)) return 'Dönüş tarihini seçin.';
  if (returnIso < todayIso) return 'Geçmiş bir tarih seçilemez.';
  if (returnIso < departIso) return 'Dönüş tarihi gidiş tarihinden önce olamaz.';
  return null;
}

/** Departing later than the chosen return pulls the return date along (never before the departure). */
export function clampReturn(departIso: string, returnIso: string): string {
  return returnIso < departIso ? departIso : returnIso;
}

/** "Gidiş ve dönüş sepette: ₺3.400,00" when both legs have an offer in the cart (same currency), else null. */
export function bothInCartText(items: CartItem[], outOffers: LegOffer[], backOffers: LegOffer[]): string | null {
  const out = legCartTotal(items, outOffers);
  const back = legCartTotal(items, backOffers);
  if (!out || !back || out.currency !== back.currency) return null;
  return `Gidiş ve dönüş sepette: ${money(out.total + back.total, out.currency)}`;
}

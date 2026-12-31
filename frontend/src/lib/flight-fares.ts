/** Pure helpers of the flight low-fare date strip (SEARCH-DISCOVERY-CONTRACT.md section 10). No api imports: node tests load this file directly. */

export interface FareDay { date: string; minPrice: number | null; currency: string | null; flights?: number; trips?: number }

export interface FareChip {
  date: string;
  /** "Pzt 01.12" */
  title: string;
  /** "1.250 TL" or "Uçuş yok" */
  priceText: string;
  /** "Pazartesi 1 Aralık, en düşük 1.250 TL" */
  label: string;
  hasPrice: boolean;
  selected: boolean;
  cheapest: boolean;
}

export const FARE_STRIP_DAYS = 7;
const DAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const DAYS_FULL = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const p2 = (n: number) => String(n).padStart(2, '0');

function parseIso(s: string): Date | null {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}

const toIso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

/** "1.250" (rounded up so the strip never understates, dot thousands separator). */
export function stripPrice(amount: number): string {
  const n = Math.ceil(amount);
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return n < 0 ? `-${digits}` : digits;
}

const currencyText = (c: string | null) => (c === null || c === 'TRY' ? 'TL' : c);

/** First day of the strip: max(today, selected - 3). Null when a date is malformed. */
export function stripStart(selected: string, today: string): string | null {
  const sel = parseIso(selected);
  const now = parseIso(today);
  if (!sel || !now) return null;
  const from = new Date(sel.getFullYear(), sel.getMonth(), sel.getDate() - 3);
  return toIso(from < now ? now : from);
}

/** Cheapest day marker only counts when at least two days have a price (a tie at the minimum marks nothing). */
export function cheapestDates(days: FareDay[]): Set<string> {
  const priced = days.filter(d => d.minPrice !== null);
  if (priced.length < 2) return new Set();
  const min = Math.min(...priced.map(d => d.minPrice as number));
  const lowest = priced.filter(d => d.minPrice === min);
  return lowest.length === 1 ? new Set([lowest[0].date]) : new Set();
}

/** PERSONA-FIXES-CONTRACT 7.7: `feePerPax` (TRY, per passenger) is in every TRY chip price, as in the list and the cart. */
export function fareChips(days: FareDay[], selected: string, emptyWord = 'Uçuş yok', feePerPax = 0): FareChip[] {
  const cheapest = cheapestDates(days);
  const chips: FareChip[] = [];
  for (const d of days) {
    const date = parseIso(d.date);
    if (!date) continue;
    const hasPrice = d.minPrice !== null;
    const fee = d.currency === 'TRY' && feePerPax > 0 ? feePerPax : 0;
    const priceText = hasPrice ? `${stripPrice(Math.round(((d.minPrice as number) + fee) * 100) / 100)} ${currencyText(d.currency)}` : emptyWord;
    const dayText = `${DAYS_FULL[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
    chips.push({
      date: d.date,
      title: `${DAYS_SHORT[date.getDay()]} ${p2(date.getDate())}.${p2(date.getMonth() + 1)}`,
      priceText,
      label: hasPrice ? `${dayText}, en düşük ${priceText}${fee > 0 ? ', hizmet bedeli dahil' : ''}` : `${dayText}, ${emptyWord.toLowerCase()}`,
      hasPrice,
      selected: d.date === selected,
      cheapest: cheapest.has(d.date),
    });
  }
  return chips;
}

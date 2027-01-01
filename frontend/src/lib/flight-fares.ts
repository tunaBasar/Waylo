/** Pure helpers of the flight low-fare date strip (SEARCH-DISCOVERY-CONTRACT.md section 10). No api imports: node tests load this file directly. */

// DECISIONS-3112-CONTRACT 9.3: `t` and `locale` come last; the inline default keeps the Turkish output and no imports.
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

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
export function stripPrice(amount: number, sep = '.'): string {
  const n = Math.ceil(amount);
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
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

/**
 * PERSONA-FIXES-CONTRACT 7.7: `feePerPax` (TRY, per passenger) is in every TRY chip price, as in the list and the cart.
 * Persona i6: the calendar knows only our own flights, other airlines may fly on a day without a price, so such a day
 * never says "Uçuş yok" but "Fiyat için seçin" (FLIGHT_NO_PRICE_TEXT); the bus strip passes its own "Sefer yok".
 */
export const FLIGHT_NO_PRICE_TEXT = 'Fiyat için seçin';
export function fareChips(days: FareDay[], selected: string, emptyWord = FLIGHT_NO_PRICE_TEXT, feePerPax = 0, t: TFn = trT, locale = 'tr-TR'): FareChip[] {
  const cheapest = cheapestDates(days);
  const chips: FareChip[] = [];
  const tr = locale === 'tr-TR';
  const name = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, o).format(d);
  const empty = t(emptyWord);
  for (const d of days) {
    const date = parseIso(d.date);
    if (!date) continue;
    const hasPrice = d.minPrice !== null;
    const fee = d.currency === 'TRY' && feePerPax > 0 ? feePerPax : 0;
    const priceText = hasPrice ? `${stripPrice(Math.round(((d.minPrice as number) + fee) * 100) / 100, tr ? '.' : ',')} ${currencyText(d.currency)}` : empty;
    // Turkish keeps its own day and month names; other languages take them from Intl.
    const dayText = tr ? `${DAYS_FULL[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}` : name(date, { weekday: 'long', day: 'numeric', month: 'long' });
    const shortDay = tr ? DAYS_SHORT[date.getDay()] : name(date, { weekday: 'short' });
    chips.push({
      date: d.date,
      // I18N-GLOSSARY dates: "Paz 17.01" in Turkish, "Sun 17 Jan" in English
      title: tr ? `${shortDay} ${p2(date.getDate())}.${p2(date.getMonth() + 1)}` : name(date, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''),
      priceText,
      label: hasPrice
        ? (fee > 0 ? t('{day}, en düşük {price}, hizmet bedeli dahil', { day: dayText, price: priceText }) : t('{day}, en düşük {price}', { day: dayText, price: priceText }))
        : `${dayText}, ${tr ? empty.toLowerCase() : empty}`,
      hasPrice,
      selected: d.date === selected,
      cheapest: cheapest.has(d.date),
    });
  }
  return chips;
}

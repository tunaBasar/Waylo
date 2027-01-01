
import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;
import { addDays, isoDate, parseIsoDate } from '@/features/dates';
import { weekdayDayMonthText } from '@/features/shortDate';

/** One entry of GET /api/flight-offers/calendar (SEARCH-DISCOVERY-CONTRACT.md section 10). */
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
// Turkish source keys, translated where shown: t(DAYS_FULL[i]).
const DAYS_FULL = [t('Pazar'), t('Pazartesi'), t('Salı'), t('Çarşamba'), t('Perşembe'), t('Cuma'), t('Cumartesi')];
const MONTHS_TR = [t('Ocak'), t('Şubat'), t('Mart'), t('Nisan'), t('Mayıs'), t('Haziran'), t('Temmuz'), t('Ağustos'), t('Eylül'), t('Ekim'), t('Kasım'), t('Aralık')];

/** "1.250" (rounded up so the strip never understates, dot thousands separator). */
export function stripPrice(amount: number, locale = 'tr-TR'): string {
  const n = Math.ceil(amount);
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, locale.startsWith('tr') ? '.' : ',');
  return n < 0 ? `-${digits}` : digits;
}

const currencyText = (c: string | null) => (c === null || c === 'TRY' ? 'TL' : c);

/** First day of the strip: max(today, selected - 3). Null when a date is malformed. */
export function stripStart(selected: string, today: string): string | null {
  const sel = parseIsoDate(selected);
  const now = parseIsoDate(today);
  if (!sel || !now) return null;
  const from = addDays(sel, -3);
  return isoDate(from < now ? now : from);
}

/** Cheapest day marker only counts when at least two days have a price (a tie at the minimum marks nothing). */
export function cheapestDates(days: FareDay[]): Set<string> {
  const priced = days.filter((d) => d.minPrice !== null);
  if (priced.length < 2) return new Set();
  const min = Math.min(...priced.map((d) => d.minPrice as number));
  const lowest = priced.filter((d) => d.minPrice === min);
  return lowest.length === 1 ? new Set([lowest[0].date]) : new Set();
}

/** PERSONA-FIXES-CONTRACT 7.7: `feePerPax` (TRY, per passenger) is in every TRY chip price, as in the list and the cart. */
export const FLIGHT_NO_PRICE_TEXT = 'Fiyat için seçin';

export function fareChips(days: FareDay[], selected: string, emptyText?: string, feePerPax = 0, t: TFn = trT, locale = 'tr-TR'): FareChip[] {
  // persona i6: the calendar knows only our own flights; other airlines may fly, so never "Uçuş yok" (twin of the web)
  const emptyWord = emptyText ?? t(FLIGHT_NO_PRICE_TEXT);
  const cheapest = cheapestDates(days);
  const chips: FareChip[] = [];
  for (const d of days) {
    const date = parseIsoDate(d.date);
    if (!date) continue;
    const hasPrice = d.minPrice !== null;
    const fee = d.currency === 'TRY' && feePerPax > 0 ? feePerPax : 0;
    const priceText = hasPrice ? `${stripPrice(Math.round(((d.minPrice as number) + fee) * 100) / 100, locale)} ${currencyText(d.currency)}` : emptyWord;
    const dayText = `${t(DAYS_FULL[date.getDay()])} ${date.getDate()} ${t(MONTHS_TR[date.getMonth()])}`;
    chips.push({
      date: d.date,
      // I18N-GLOSSARY dates: "Paz 17.01" in Turkish, "Sun 17 Jan" in English
      title: weekdayDayMonthText(d.date, locale),
      priceText,
      label: hasPrice
        ? (fee > 0 ? t('{day}, en düşük {price}, hizmet bedeli dahil', { day: dayText, price: priceText }) : t('{day}, en düşük {price}', { day: dayText, price: priceText }))
        : t('{day}, {status}', { day: dayText, status: emptyWord.toLocaleLowerCase(locale) }),
      hasPrice,
      selected: d.date === selected,
      cheapest: cheapest.has(d.date),
    });
  }
  return chips;
}

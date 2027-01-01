/**
 * Admin tax rates page logic (TAX-ADMIN-CONTRACT.md section 2). Pure helpers, no imports, so node tests can load it.
 * Rates are fractions (0.01 = %1). Rows: global scope only.
 */
export type TaxVertical = 'HOTEL' | 'FLIGHT' | 'CAR' | 'BUS' | 'TOUR';
export type TaxType = 'KDV' | 'KONAKLAMA_VERGISI';

export const TAX_VERTICALS: TaxVertical[] = ['HOTEL', 'FLIGHT', 'CAR', 'BUS', 'TOUR'];
export const TAX_VERTICAL_LABEL: Record<TaxVertical, string> = { HOTEL: 'Otel', FLIGHT: 'Uçuş', CAR: 'Araç', BUS: 'Otobüs', TOUR: 'Tur' };
export const TAX_TYPES: TaxType[] = ['KDV', 'KONAKLAMA_VERGISI'];
export const TAX_TYPE_LABEL: Record<string, string> = { KDV: 'KDV', KONAKLAMA_VERGISI: 'Konaklama vergisi' };
export const NO_RATE_TEXT = 'Bu ürün türü için oran girilmedi; fişte vergi dökümü gösterilmez.';

export interface TaxRow {
  id: string; vertical: string; scopeOrgId: string | null; taxType: string; rate: number; validFrom: string;
  note?: string | null; createdBy?: string | null; createdAt?: string | null; inEffect?: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function todayIstanbul(now: Date = new Date()): string {
  const t = new Date(now.getTime() + 3 * 3_600_000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** "2027-01-01T00:00:00" -> "01.01.2027". */
export function dmy(validFrom: string): string {
  return `${validFrom.slice(8, 10)}.${validFrom.slice(5, 7)}.${validFrom.slice(0, 4)}`;
}

/** 0.01 -> "%1", 0.105 -> "%10,5". */
export function pct(rate: number): string {
  return `%${String(Math.round(rate * 10000) / 100).replace('.', ',')}`;
}

/** "1" -> 0.01, "1,5" -> 0.015, "%2" -> 0.02. Null when not a percentage between 0 and 100. */
export function parsePercent(input: string): number | null {
  const s = input.trim().replace('%', '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const v = Number(s);
  return v > 100 ? null : Math.round(v * 100) / 10000;
}

export interface TaxGroup { current: TaxRow | null; next: TaxRow | null; history: TaxRow[] }

/** Rows of one vertical and type: the one in effect, the next scheduled one, and every row newest first. */
export function groupRows(rows: TaxRow[], vertical: string, type: string, now: Date = new Date()): TaxGroup {
  const today = todayIstanbul(now);
  const mine = rows.filter(r => r.vertical === vertical && r.taxType === type && r.scopeOrgId == null)
    .sort((a, b) => b.validFrom.localeCompare(a.validFrom));
  const started = mine.filter(r => r.validFrom.slice(0, 10) <= today);
  const future = mine.filter(r => r.validFrom.slice(0, 10) > today);
  return { current: started[0] ?? null, next: future[future.length - 1] ?? null, history: mine };
}

interface Word { front: boolean; vowelEnd: boolean; voiceless: boolean }
const W = (front: boolean, vowelEnd: boolean, voiceless: boolean): Word => ({ front, vowelEnd, voiceless });
const ONES: Word[] = [W(false, false, false), W(true, false, false), W(true, true, false), W(true, false, true), W(true, false, true),
  W(true, false, true), W(false, true, false), W(true, true, false), W(true, false, false), W(false, false, false)];
const TENS: Record<number, Word> = { 1: W(false, false, false), 2: W(true, true, false), 3: W(false, false, false), 4: W(false, false, true),
  5: W(true, true, false), 6: W(false, false, true), 7: W(true, false, true), 8: W(true, false, false), 9: W(false, false, false) };

/** Turkish case suffix after a spoken number: "2027" + 'de, "%1" + 'den, "%2" + 'ye. Decimals follow the last digit. */
export function trSuffix(numberText: string, kind: 'locative' | 'ablative' | 'dative'): string {
  const digits = numberText.replace(/\D/g, '');
  const last = Number(digits.slice(-1) || '0');
  const tens = Number(digits.slice(-2, -1) || '0');
  const decimal = numberText.includes(',');
  let w: Word;
  if (last !== 0 || decimal) w = ONES[last];
  else if (tens !== 0) w = TENS[tens];
  else w = digits.length >= 4 && digits.slice(-3) === '000' ? W(true, false, false) : W(true, false, false);
  const vowel = w.front ? 'e' : 'a';
  if (kind === 'dative') return `'${w.vowelEnd ? 'y' : ''}${vowel}`;
  const d = w.voiceless ? 't' : 'd';
  return kind === 'locative' ? `'${d}${vowel}` : `'${d}${vowel}n`;
}

/** Banners for changes scheduled within `days` days, e.g. "Konaklama vergisi 01.01.2027'de %1'den %2'ye geçiyor." */
export function upcomingChanges(rows: TaxRow[], now: Date = new Date(), days = 60): string[] {
  const today = todayIstanbul(now);
  const limit = todayIstanbul(new Date(now.getTime() + days * 86_400_000));
  const out: string[] = [];
  for (const v of TAX_VERTICALS) {
    for (const t of TAX_TYPES) {
      const g = groupRows(rows, v, t, now);
      if (!g.next) continue;
      const day = g.next.validFrom.slice(0, 10);
      if (day <= today || day > limit) continue;
      const date = dmy(g.next.validFrom);
      const label = v === 'HOTEL' ? TAX_TYPE_LABEL[t] : `${TAX_VERTICAL_LABEL[v]} ${TAX_TYPE_LABEL[t]}`;
      const to = pct(g.next.rate).slice(1).replace('.', ',');
      if (g.current) {
        const from = pct(g.current.rate).slice(1);
        out.push(`${label} ${date.slice(0, 10)}${trSuffix(date.slice(6), 'locative')} ${pct(g.current.rate)}${trSuffix(from, 'ablative')} ${pct(g.next.rate)}${trSuffix(to, 'dative')} geçiyor. Gerekirse bu satırı düzeltin.`);
      } else {
        out.push(`${label} ${date}${trSuffix(date.slice(6), 'locative')} ${pct(g.next.rate)} ile başlıyor.`);
      }
    }
  }
  return out;
}

export interface SplitLine { type: string; rate: number; amount: number }

/** Inclusive split in kuruş (HALF_UP); base absorbs rounding. rates are fractions with up to 4 decimals. */
export function splitInclusive(gross: number, rates: Array<{ type: string; rate: number }>): { base: number; lines: SplitLine[] } {
  const g = Math.round(gross * 100);
  const bp = rates.map(r => Math.round(r.rate * 10000));
  const den = 10000 + bp.reduce((a, b) => a + b, 0);
  const lines = rates.map((r, i) => {
    const num = g * bp[i];
    const cents = Math.floor((2 * num + den) / (2 * den));
    return { type: r.type, rate: r.rate, amount: cents / 100 };
  });
  const taxSum = lines.reduce((a, l) => a + Math.round(l.amount * 100), 0);
  return { base: (g - taxSum) / 100, lines };
}


type FillT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fillT: FillT = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** Order screens: "KDV 1.000,00 TL · Konaklama vergisi 100,00 TL". Empty string without lines. */
export function taxLinesText(lines: Array<{ type: string; amount: number }> | null | undefined, currency = 'TRY', t: FillT = fillT, locale = 'tr-TR'): string {
  if (!lines || lines.length === 0) return '';
  const unit = currency === 'TRY' ? 'TL' : currency;
  return lines.map(l => `${TAX_TYPE_LABEL[l.type] ? t(TAX_TYPE_LABEL[l.type]) : l.type} ${l.amount.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unit}`).join(' · ');
}

/** D133 item 5 (customer order): the accommodation tax is inside the paid price; it is not charged again. */
export const ACCOMMODATION_TAX_EXPLAIN =
  'Konaklama vergisi ödediğiniz fiyatın içindedir, ayrıca alınmaz. Vergiyi otel öder.';

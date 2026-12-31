/** Display only: old hotel orders stored "2026-11-27-2026-11-29, 2 gece, 1 oda". Shows the leading ISO range as dd.MM.yyyy-dd.MM.yyyy. */
export function displayItemText(text: string | null | undefined, t?: (text: string, values?: Readonly<Record<string, string | number>>) => string): string {
  if (!text) return '';
  const dated = text.replace(/^(\d{4})-(\d{2})-(\d{2})-(\d{4})-(\d{2})-(\d{2})(?=\D|$)/, '$3.$2.$1-$6.$5.$4');
  // DECISIONS-3112 9.2: the counted words of the stored line ("2 gece, 1 oda") follow the page language; names stay as stored.
  return t ? dated.replace(/(\d+) (gece|oda|yetişkin|çocuk|bebek|koltuk|kişi|yolcu|gün)(?![\p{L}])/gu, (_m, n: string, w: string) => t(`{count} ${w}`, { count: Number(n) })) : dated;
}


type FillT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fillT: FillT = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** Pay-by line of a pending order: "(31.12.2026 09:28 saatine kadar ödeme yapın)"; `when` is the formatted deadline. */
export const payUntilText = (when: string, t: FillT = fillT): string => t('({when} saatine kadar ödeme yapın)', { when });

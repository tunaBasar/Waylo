/** Display only: old hotel orders stored "2026-11-27-2026-11-29, 2 gece, 1 oda". Shows the leading ISO range as dd.MM.yyyy-dd.MM.yyyy. */
export function displayItemText(text: string | null | undefined, t?: (text: string, values?: Readonly<Record<string, string | number>>) => string): string {
  if (!text) return '';
  const dated = text.replace(/^(\d{4})-(\d{2})-(\d{2})-(\d{4})-(\d{2})-(\d{2})(?=\D|$)/, '$3.$2.$1-$6.$5.$4');
  // DECISIONS-3112 9.2: the counted words of the stored line ("2 gece, 1 oda") follow the page language; names stay as stored.
  if (!t) return dated;
  const counted = dated.replace(/(\d+) (gece|oda|yetişkin|çocuk|bebek|koltuk|kişi|yolcu|gün)(?![\p{L}])/gu, (_m, n: string, w: string) => t(`{count} ${w}`, { count: Number(n) }));
  // Bus and flight lines of package-booking (busDescription, flightDescription): ", biniş <stop>" and ", koltuk 1, 2" /
  // ", koltuk 12A" at the end. The stop name stays as stored (same frames as the mails, CountWords.java).
  // English page: the dates the line carries ("07.01.2027 21:00") get slashes, like the rest of the page
  const english = t('biniş {stop}', { stop: 'x' }) !== 'biniş x';
  const dates = english ? counted.replace(/(\d{2})\.(\d{2})\.(\d{4})(?!\d)/g, '$1/$2/$3') : counted;
  // Car line "Renault Clio veya benzeri (Ekonomi, Manuel)": "or similar", the class and the gearbox follow the language,
  // the model stays as stored
  const car = dates.replace(/^(.+?) veya benzeri \(([^,()]+)(?:, ([^,()]+))?\)/u, (_m, model: string, cls: string, gear?: string) =>
    gear ? t('{model} veya benzeri ({carClass}, {gearbox})', { model, carClass: t(cls), gearbox: t(gear) })
      : t('{model} veya benzeri ({carClass})', { model, carClass: t(cls) }));
  return car
    .replace(/, biniş (.+?)(?=, koltuk |$)/u, (_m, stop: string) => `, ${t('biniş {stop}', { stop })}`)
    .replace(/, koltuk ([0-9A-Z]+(?:, [0-9A-Z]+)*)$/u, (_m, seats: string) => `, ${t('koltuk {seats}', { seats, count: seats.split(', ').length })}`);
}


type FillT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fillT: FillT = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** Pay-by line of a pending order: "(31.12.2026 09:28 saatine kadar ödeme yapın)"; `when` is the formatted deadline. */
export const payUntilText = (when: string, t: FillT = fillT): string => t('({when} saatine kadar ödeme yapın)', { when });

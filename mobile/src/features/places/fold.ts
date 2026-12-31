/** Same folding as the backend PlaceNames: Turkish letters to ASCII, lower case, no diacritics. */
export function fold(text: string): string {
  return text
    .trim()
    .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
    .replace(/Ş/g, 's').replace(/ş/g, 's')
    .replace(/Ğ/g, 'g').replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u').replace(/ü/g, 'u')
    .replace(/Ö/g, 'o').replace(/ö/g, 'o')
    .replace(/Ç/g, 'c').replace(/ç/g, 'c')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export interface Suggestion {
  key: string;
  title: string;
  subtitle?: string;
  value: string;
  /** District or region typed for a row that leads elsewhere ("Kaş" of "Kaş (Antalya)", PERSONA-FIXES 9.6). */
  alias?: string;
}

/** The suggestion whose folded title or value equals the folded text (an exact typed match counts as selected). */
export function pickExact(text: string, suggestions: Suggestion[]): Suggestion | null {
  const f = fold(text);
  if (!f) return null;
  return suggestions.find((s) => fold(s.title) === f || fold(s.value) === f || (!!s.alias && fold(s.alias) === f)) ?? null;
}

/** Trailing-edge debounce with cancel. */
export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const run = (...a: A) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; fn(...a); }, ms);
  };
  run.cancel = () => { if (timer) clearTimeout(timer); timer = null; };
  return run;
}

/** One entry per folded city, first spelling wins; counts terminals. */
export function distinctCities(terminals: { city: string }[]): { city: string; count: number }[] {
  const map = new Map<string, { city: string; count: number }>();
  for (const t of terminals) {
    const k = fold(t.city);
    if (!k) continue;
    const cur = map.get(k);
    if (cur) cur.count += 1; else map.set(k, { city: t.city, count: 1 });
  }
  return [...map.values()];
}

/**
 * The place the user means: the picked suggestion while the text still shows it, else an exact folded match among
 * the fetched suggestions. Null when nothing matches or the lookup fails.
 */
export async function resolvePlace(
  text: string, selected: Suggestion | null | undefined, fetchSuggestions: (q: string) => Promise<Suggestion[]>,
): Promise<Suggestion | null> {
  if (!text.trim()) return null;
  if (selected && (fold(selected.title) === fold(text) || fold(selected.value) === fold(text))) return selected;
  try {
    return pickExact(text, await fetchSuggestions(text));
  } catch {
    return null;
  }
}

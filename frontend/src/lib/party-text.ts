/**
 * i2-aile-3 (01.01.2027): one way to count people on every screen and document, web and app (the app keeps the same
 * file, mobile/src/features/partyText.ts). Under 2 years is "bebek" and counted apart from "çocuk":
 * "2 yetişkin, 1 çocuk (7 yaş), 1 bebek". Import-free; t defaults to Turkish with {placeholders} filled.
 */
export type PartyT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: PartyT = (text, values) => text.replace(/\{(\w+)\}/g, (all, k: string) => (values && k in values ? String(values[k]) : all));

/** Under 2 on the day is a baby (airline and hotel practice; the hotel form asks "Bebek (0-1)"). */
export const INFANT_MAX_AGE = 1;

/** Ages split into children (2-17) and babies (0-1). Unknown or broken ages count as children. */
export function splitAges(ages: readonly number[] | null | undefined): { childAges: number[]; infants: number } {
  const list = Array.isArray(ages) ? ages : [];
  const infants = list.filter(a => Number.isFinite(a) && a >= 0 && a <= INFANT_MAX_AGE).length;
  return { childAges: list.filter(a => !(Number.isFinite(a) && a >= 0 && a <= INFANT_MAX_AGE)), infants };
}

/**
 * kids: the children's ages (babies among them are moved to "bebek") or only their number when no ages are known.
 * infants: babies known apart (flights); added to the babies found in the ages.
 */
export function partyText(adults: number, kids: readonly number[] | number | null | undefined, infants = 0, t: PartyT = fill): string {
  let childCount: number;
  let ages: number[] = [];
  let babies = Math.max(0, infants || 0);
  if (typeof kids === 'number') childCount = Math.max(0, kids);
  else {
    const s = splitAges(kids);
    ages = s.childAges;
    childCount = ages.length;
    babies += s.infants;
  }
  const out = [t('{count} yetişkin', { count: Math.max(0, adults || 0) })];
  if (childCount > 0) {
    out.push(ages.length === childCount && ages.every(a => Number.isFinite(a))
      ? t('{count} çocuk ({ages} yaş)', { count: childCount, ages: ages.join(', ') })
      : t('{count} çocuk', { count: childCount }));
  }
  if (babies > 0) out.push(t('{count} bebek', { count: babies }));
  return out.join(', ');
}


/**
 * Hotel forms ask "Çocuk" (2-17) and "Bebek (0-1)" apart but send one childrenAges list as today (the hotel counts
 * every entry): keeps the ages already chosen, new children start at 5 and new babies at 1. Children first, then babies.
 */
export function resizeParty(ages: readonly number[], kids: number, babies: number, max = 10): number[] {
  const { childAges } = splitAges(ages);
  const baby = (Array.isArray(ages) ? ages : []).filter(a => Number.isFinite(a) && a >= 0 && a <= INFANT_MAX_AGE);
  const k = Math.max(0, Math.min(max, Math.floor(kids) || 0));
  const b = Math.max(0, Math.min(max - k, Math.floor(babies) || 0));
  const kidsOut = k <= childAges.length ? childAges.slice(0, k) : [...childAges, ...Array(k - childAges.length).fill(5)];
  const babiesOut = b <= baby.length ? baby.slice(0, b) : [...baby, ...Array(b - baby.length).fill(1)];
  return [...kidsOut.map(a => Math.max(2, Math.min(17, a))), ...babiesOut];
}

/** Only the children and babies of a party: "1 çocuk (7 yaş), 1 bebek"; '' for none. */
export function kidsText(ages: readonly number[] | null | undefined, t: PartyT = fill): string {
  return partyText(0, ages, 0, t).split(', ').slice(1).join(', ');
}

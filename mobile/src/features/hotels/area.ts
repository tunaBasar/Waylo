/**
 * PERSONA-FIXES 9.6: a district picked in the city box ("Kaş (Antalya)") searches its province and shows the
 * district's hotels first. A hotel is in the district when its address or name contains the district name
 * (Turkish letters folded). Pure and import-free so node tests can load it.
 */

const TR: Record<string, string> = { 'İ': 'i', 'I': 'i', 'ı': 'i', 'Ş': 's', 'ş': 's', 'Ğ': 'g', 'ğ': 'g', 'Ü': 'u', 'ü': 'u', 'Ö': 'o', 'ö': 'o', 'Ç': 'c', 'ç': 'c' };
const fold = (s: string | null | undefined): string =>
  (s ?? '').trim().replace(/[İIıŞşĞğÜüÖöÇç]/g, c => TR[c] ?? c).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** The district a typeahead option stands for, or null: only rows whose alias differs from the searched city. */
export function areaOf(o: { value: string; alias?: string } | null | undefined): string | null {
  if (!o?.alias) return null;
  return fold(o.alias) && fold(o.alias) !== fold(o.value) ? o.alias : null;
}

export function inArea(h: { name?: string | null; address?: string | null }, area: string): boolean {
  const a = fold(area);
  if (!a) return false;
  return new RegExp(`(^|[^a-z0-9])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(`${fold(h.address)} ${fold(h.name)}`);
}

export interface AreaSplit<T> { area: string; inside: T[]; others: T[] }

/** District hotels first, the rest of the province after; order inside each group kept. Null without an area. */
export function splitByArea<T extends { name?: string | null; address?: string | null }>(hotels: T[], area: string | null | undefined): AreaSplit<T> | null {
  if (!area || !fold(area)) return null;
  const inside = hotels.filter(h => inArea(h, area));
  return { area, inside, others: hotels.filter(h => !inArea(h, area)) };
}

export const areaHeading = (area: string, count: number): string => `${area} (${count} otel)`;
/** Neutral wording: no Turkish suffix on a place name. */
export const othersHeading = (city: string): string => `${city} içindeki diğer oteller`;
export const areaEmptyText = (area: string, city: string): string => `${area} bölgesinde aramanıza uygun otel bulunamadı, ${city} içindeki otelleri gösteriyoruz.`;

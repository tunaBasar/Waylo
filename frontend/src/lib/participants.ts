/**
 * z3 01.01.2027: participant lists of the field staff (tour guide, conductor): the age group in words and the search by
 * name. Pure and import-free.
 */

/** "Çocuk" under 18 on the day, "Yetişkin" from 18; no age: empty. */
export function ageGroupText(age: number | null | undefined): string {
  if (typeof age !== 'number' || !Number.isFinite(age)) return '';
  return age < 18 ? 'Çocuk' : 'Yetişkin';
}

const fold = (s: string) => s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');

/** Rows whose name contains every word of the query, ignoring case and Turkish accents ("sukru" finds "Şükrü"). */
export function filterByName<T extends { name?: string | null }>(rows: T[], query: string): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  return rows.filter(r => { const n = fold(r.name ?? ''); return words.every(w => n.includes(w)); });
}

/**
 * y4: a group larger than the largest car. "Bu grup için iki araç gerekir" with the split that fits (largest car first),
 * from the seats of the cars on the page. Pure and import-free; twin of mobile/src/features/car/carGroup.ts.
 */
type FillT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fillT: FillT = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** Cars needed and the people per car, or null when one car is enough or nothing is known. */
export function carSplit(people: number, seatCounts: (number | null | undefined)[]): { cars: number; largest: number; perCar: number[] } | null {
  const seats = seatCounts.filter((n): n is number => typeof n === 'number' && n > 0);
  if (people <= 0 || seats.length === 0) return null;
  const largest = Math.max(...seats);
  if (people <= largest) return null;
  const cars = Math.ceil(people / largest);
  const perCar = Array.from({ length: cars }, (_, k) => Math.min(largest, people - k * largest));
  return { cars, largest, perCar };
}

export function carSplitText(people: number, seatCounts: (number | null | undefined)[], t: FillT = fillT): string | null {
  const s = carSplit(people, seatCounts);
  if (!s) return null;
  return t('{people} kişi için en büyük araç {largest} koltuklu. Bu grup için {cars} araç gerekir: {split} kişi. İkinci aracı aynı tarihler için aşağıdan sepete ekleyebilirsiniz.',
    { people, largest: s.largest, cars: s.cars, split: s.perCar.join(' + ') });
}

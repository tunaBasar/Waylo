/**
 * i4-cift 01.01.2027: a hotel opened from favourites, "Son baktıklarınız" or the map carries no dates. It used to open with
 * today and 1 adult (the price of one person). Now: the stay of the trip context (the last search or stay) when it is for
 * this hotel's city and still ahead, otherwise no dates at all. Import-free twin of mobile/src/features/hotel/stayFromTrip.ts.
 */
export interface TripLike { city?: string; start?: string; end?: string; adults?: number; childAges?: number[] }

const norm = (s: string) => s.trim().toLocaleLowerCase('tr-TR');
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function stayFromTrip(ctx: TripLike | null | undefined, hotelCity: string | null | undefined, today: string)
  : { checkIn: string; checkOut: string; adults: number; childrenAges: number[] } | null {
  if (!ctx || !hotelCity || !ctx.city || norm(ctx.city) !== norm(hotelCity)) return null;
  if (!ctx.start || !ctx.end || !ISO.test(ctx.start) || !ISO.test(ctx.end) || ctx.start < today || ctx.end <= ctx.start) return null;
  const adults = ctx.adults && ctx.adults >= 1 ? ctx.adults : 2;
  return { checkIn: ctx.start, checkOut: ctx.end, adults, childrenAges: (ctx.childAges ?? []).filter(a => Number.isInteger(a) && a >= 0 && a <= 17) };
}

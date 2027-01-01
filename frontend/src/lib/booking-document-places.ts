import type { DocItem } from '@/lib/booking-document';

export interface PlacesFetchers {
  hotel: (id: string) => Promise<{ name: string | null; address: string | null; city: string | null; phone?: string | null; lines?: string[] }>;
  branch: (id: string) => Promise<{ name: string; address: string }>;
  /** PERSONA-FIXES 9.3: passengers, seats and booking code of a bus item from its e-ticket (optional). */
  bus?: (bookingId: string) => Promise<DocItem['bus']>;
  /** D125: the rental of a car item (fulfillmentRef) for its price lines (optional). */
  rental?: (rentalId: string) => Promise<DocItem['carPrice']>;
}

const settled = <T,>(r: PromiseSettledResult<T>): T | null => (r.status === 'fulfilled' ? r.value : null);
const none = () => Promise.reject(new Error('none'));

/** D120: hotel and branch facts, best effort in parallel; a failed fetch only leaves its rows out. */
export async function withPlaces(items: DocItem[], f: PlacesFetchers): Promise<DocItem[]> {
  return Promise.all(items.map(async (i) => {
    if (i.vertical === 'HOTEL' && i.hotelId) {
      const [h] = await Promise.allSettled([f.hotel(i.hotelId)]);
      const hotel = settled(h);
      return { ...i, hotel: hotel ? { name: hotel.name, address: hotel.address, city: hotel.city, phone: hotel.phone ?? null, arrivalLines: hotel.lines ?? null } : null };
    }
    if (i.vertical === 'CAR' && (i.pickupBranchId || i.returnBranchId)) {
      const same = i.pickupBranchId === i.returnBranchId;
      const [p, r, c] = await Promise.allSettled([
        i.pickupBranchId ? f.branch(i.pickupBranchId) : none(),
        i.returnBranchId && !same ? f.branch(i.returnBranchId) : none(),
        i.fulfillmentRef && f.rental ? f.rental(i.fulfillmentRef) : none(),
      ]);
      const pickup = settled(p);
      const ret = same ? pickup : settled(r);
      return {
        ...i,
        pickupBranch: pickup ? { name: pickup.name, address: pickup.address } : null,
        returnBranch: ret ? { name: ret.name, address: ret.address } : null,
        carPrice: settled(c) ?? null,
      };
    }
    if (i.vertical === 'BUS' && i.fulfillmentRef && f.bus) {
      const [b] = await Promise.allSettled([f.bus(i.fulfillmentRef)]);
      return { ...i, bus: settled(b) ?? null };
    }
    return i;
  }));
}

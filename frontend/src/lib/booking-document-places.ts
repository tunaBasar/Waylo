import type { DocItem } from '@/lib/booking-document';

export interface PlacesFetchers {
  hotel: (id: string) => Promise<{ name: string; address: string; city: string }>;
  branch: (id: string) => Promise<{ name: string; address: string }>;
}

const settled = <T,>(r: PromiseSettledResult<T>): T | null => (r.status === 'fulfilled' ? r.value : null);
const none = () => Promise.reject(new Error('none'));

/** D120: hotel and branch facts, best effort in parallel; a failed fetch only leaves its rows out. */
export async function withPlaces(items: DocItem[], f: PlacesFetchers): Promise<DocItem[]> {
  return Promise.all(items.map(async (i) => {
    if (i.vertical === 'HOTEL' && i.hotelId) {
      const [h] = await Promise.allSettled([f.hotel(i.hotelId)]);
      const hotel = settled(h);
      return { ...i, hotel: hotel ? { name: hotel.name, address: hotel.address, city: hotel.city } : null };
    }
    if (i.vertical === 'CAR' && (i.pickupBranchId || i.returnBranchId)) {
      const same = i.pickupBranchId === i.returnBranchId;
      const [p, r] = await Promise.allSettled([
        i.pickupBranchId ? f.branch(i.pickupBranchId) : none(),
        i.returnBranchId && !same ? f.branch(i.returnBranchId) : none(),
      ]);
      const pickup = settled(p);
      const ret = same ? pickup : settled(r);
      return {
        ...i,
        pickupBranch: pickup ? { name: pickup.name, address: pickup.address } : null,
        returnBranch: ret ? { name: ret.name, address: ret.address } : null,
      };
    }
    return i;
  }));
}

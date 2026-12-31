import type { AfterOrder } from './helpers';

/**
 * After-order actions of passenger cards whose order is placed later (bus seats go to the cart first). Memory only:
 * they carry identity numbers and are never persisted; an app restart drops them (nothing is saved then).
 */
const pending = new Map<string, AfterOrder>();

/** One bus passenger in the cart: trip, segment and seat. */
export const busPassengerKey = (r: { tripId?: unknown; fromSeq?: unknown; toSeq?: unknown }, seatNo: unknown) =>
  `BUS|${String(r.tripId)}|${String(r.fromSeq)}|${String(r.toSeq)}|${String(seatNo)}`;

export function setPending(key: string, action: AfterOrder): void {
  if (action.kind === 'none') pending.delete(key);
  else pending.set(key, action);
}

/** One flight passenger in the cart: offer and passenger index (order of the passenger cards). */
export const flightPassengerKey = (offerId: unknown, index: number) => `FLIGHT|${String(offerId)}|${index}`;

/** One tour traveller in the cart: departure and traveller index (DECISIONS-3112 8.3). */
export const tourTravellerKey = (departureId: unknown, index: number) => `TOUR|${String(departureId)}|${index}`;

/** The actions of the bought cart items (removed from the store). */
export function takePending(items: { vertical: string; request: Record<string, unknown> }[]): AfterOrder[] {
  const out: AfterOrder[] = [];
  const take = (key: string) => { const a = pending.get(key); if (a) { out.push(a); pending.delete(key); } };
  for (const item of items) {
    if (item.vertical === 'BUS' && Array.isArray(item.request.passengers)) {
      for (const p of item.request.passengers as { seatNo?: unknown }[]) take(busPassengerKey(item.request, p?.seatNo));
    } else if (item.vertical === 'FLIGHT' && Array.isArray(item.request.flightPassengers)) {
      (item.request.flightPassengers as unknown[]).forEach((_, i) => take(flightPassengerKey(item.request.offerId, i)));
    } else if (item.vertical === 'TOUR' && Array.isArray(item.request.travellers)) {
      (item.request.travellers as unknown[]).forEach((_, i) => take(tourTravellerKey(item.request.departureId, i)));
    }
  }
  return out;
}

/** Test and logout helper. */
export function clearPending(): void { pending.clear(); }

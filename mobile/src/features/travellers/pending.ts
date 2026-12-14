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

/** The actions of the bought cart items (removed from the store). */
export function takePending(items: { vertical: string; request: Record<string, unknown> }[]): AfterOrder[] {
  const out: AfterOrder[] = [];
  for (const item of items) {
    if (item.vertical !== 'BUS' || !Array.isArray(item.request.passengers)) continue;
    for (const p of item.request.passengers as { seatNo?: unknown }[]) {
      const key = busPassengerKey(item.request, p?.seatNo);
      const a = pending.get(key);
      if (a) { out.push(a); pending.delete(key); }
    }
  }
  return out;
}

/** Test and logout helper. */
export function clearPending(): void { pending.clear(); }

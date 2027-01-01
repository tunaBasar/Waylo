import type { Order, Voucher } from '@/api';

/**
 * y10 01.01.2027: a paid order of a coming trip opens without internet ("Kaydedilmiş bilet"). Pure part: what is kept,
 * until when, and what is never kept (identity numbers). Storage in features/orders/ticketStore.ts.
 */
export interface BusPlate { orderItemId: string; plate: string; readAt: string }
export interface SavedTicket { savedAt: string; keepUntil: string; order: Order; vouchers: Voucher[] | null; plates?: BusPlate[] | null }

export const KEEP_AFTER_TRIP_MS = 7 * 86_400_000;

const IDENTITY_KEY = /^(identity(Number|No)?|passengerIdentityNumber|tckn|tcKimlik\w*|passport(No|Number)?|nationalId\w*|documentNumber)$/i;

/** A deep copy without identity numbers (the type of the document, identityType, stays: it says nothing about a person). */
export function withoutIdentity<T>(v: T): T {
  if (Array.isArray(v)) return v.map(withoutIdentity) as unknown as T;
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (!IDENTITY_KEY.test(k)) out[k] = withoutIdentity(x);
    return out as T;
  }
  return v;
}

/** Last moment of the trip: the latest date any item carries (return, check-out, arrival, pickup, departure). */
export function tripEndMs(order: Order): number | null {
  let end: number | null = null;
  const consider = (s: unknown) => {
    if (typeof s !== 'string' || !s) return;
    const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T23:59:59+03:00` : /[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s}+03:00`);
    if (Number.isFinite(ms)) end = end === null ? ms : Math.max(end, ms);
  };
  for (const i of (order.items ?? []) as unknown as Record<string, unknown>[]) {
    consider(i.returnAt); consider(i.checkOut); consider(i.pickupAt);
    const f = i.flight as Record<string, unknown> | undefined;
    if (f) { consider(f.arrivalTime); consider(f.departureTime); consider(f.arrivalAt); consider(f.departureAt); }
  }
  return end;
}

/** First moment of the trip: the earliest pickup, check-in or departure. */
export function tripStartMs(order: Order): number | null {
  let start: number | null = null;
  const consider = (s: unknown) => {
    if (typeof s !== 'string' || !s) return;
    const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00+03:00` : /[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s}+03:00`);
    if (Number.isFinite(ms)) start = start === null ? ms : Math.min(start, ms);
  };
  for (const i of (order.items ?? []) as unknown as Record<string, unknown>[]) {
    consider(i.pickupAt); consider(i.checkIn);
    const f = i.flight as Record<string, unknown> | undefined;
    if (f) { consider(f.departureTime); consider(f.departureAt); }
  }
  return start;
}

/** Kept: a paid (CONFIRMED) order whose trip has not ended more than 7 days ago. */
export function ticketFor(order: Order, vouchers: Voucher[] | null, nowMs: number): SavedTicket | null {
  if (order.status !== 'CONFIRMED') return null;
  const end = tripEndMs(order);
  if (end === null || end + KEEP_AFTER_TRIP_MS < nowMs) return null;
  return { savedAt: new Date(nowMs).toISOString(), keepUntil: new Date(end + KEEP_AFTER_TRIP_MS).toISOString(),
    order: withoutIdentity(order), vouchers: vouchers ? withoutIdentity(vouchers) : null };
}

export const stillKept = (t: SavedTicket, nowMs: number) => Date.parse(t.keepUntil) >= nowMs;

/** Strings of at most `size` characters (the OS keystore takes small values). */
export function chunks(s: string, size = 1800): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length; i += size) out.push(s.slice(i, i + size));
  return out.length ? out : [''];
}

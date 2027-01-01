import type { BusSaleInfo, Gender } from '@/api';
import { fillIn, saleInfoLines } from './seats';

/** GET /api/bus-bookings/{id}/e-ticket (BUS-COMPLIANCE-CONTRACT.md section 6.2), mirrored from frontend/src/lib/bus.ts. */
export type BusBookingStatus = 'HELD' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';

export interface BusETicketSeat {
  id: string; seatNo: number; passengerName: string; gender: Gender; price: number; status?: BusBookingStatus;
  identityType?: string | null; identityNumber?: string | null; disabled?: boolean;
  /** DECISIONS-3112 3.1: "Veli" of a minor; null for adults, missing on old tickets */
  guardianName?: string | null;
}

export interface BusETicket {
  booking: { id: string; currency: string; totalAmount: number; status: BusBookingStatus; tickets: BusETicketSeat[] };
  pnr: string;
  boardingStop: string | null; boardingAt: string | null; alightingStop: string | null; arrivalAt: string | null;
  sale: BusSaleInfo | null; agentTaxOffice: string | null; agentTaxNumber: string | null;
}

export const ETICKET_CANCELLED_BAND = 'İPTAL EDİLDİ';

export function isETicketCancelled(t: BusETicket): boolean {
  return t.booking.status === 'CANCELLED';
}

/** Carrier and seller lines (md. 36/3): carrier with authorization, agent with MERSİS, address, tax office and number. */
export function eTicketPartyLines(t: BusETicket,
  tr: (text: string, values?: Record<string, string | number>) => string = fillIn): string[] {
  const out = [...saleInfoLines(t.sale, tr)];
  if (t.sale?.carrierAddress) {
    // after the carrier's licence line when there is one, else after the carrier sentence
    const licence = out.findIndex((l) => l.startsWith(tr('Taşıyıcının yetki belgesi: {number}', { number: '' })));
    const at = licence >= 0 ? licence : out.findIndex((l) => l.startsWith(tr('Taşıyıcı: {name}', { name: '' })));
    out.splice(at + 1, 0, tr('Taşıyıcı adresi: {address}', { address: t.sale.carrierAddress }));
  }
  if (t.sale?.agentAddress) out.push(tr('Acente adresi: {address}', { address: t.sale.agentAddress }));
  if (t.agentTaxNumber) out.push(tr('Acente vergi: {number}', { number: `${t.agentTaxOffice ? `${t.agentTaxOffice} ` : ''}${t.agentTaxNumber}` }));
  return out;
}

/** "10.03.2027 20:00" from a local "yyyy-MM-ddTHH:mm" string; anything else is returned as it is. */
export function eTicketTime(iso: string | null | undefined, lang: 'tr' | 'en' = 'tr'): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  const sep = lang === 'en' ? '/' : '.';
  return m ? `${m[3]}${sep}${m[2]}${sep}${m[1]} ${m[4]}:${m[5]}` : iso;
}

/** Route of the e-ticket screen; the item's cancellation rule travels along for the cancellation text. */
export function busETicketHref(bookingId: string, policy?: string | null, freeHours?: number | null, orderId?: string | null, itemId?: string | null): string {
  const q = new URLSearchParams();
  // i1: the order and item travel along, so the ticket shows the boarding QR of that item (the order page has it too)
  if (orderId && itemId) { q.set('order', orderId); q.set('item', itemId); }
  if (policy) q.set('policy', policy);
  if (policy && freeHours != null) q.set('hours', String(freeHours));
  const qs = q.toString();
  return `/bus-eticket/${encodeURIComponent(bookingId)}${qs ? `?${qs}` : ''}`;
}

/** Local boarding time as an instant, for the cancellation rule text (Istanbul has no DST since 2016, UTC+3). */
export function boardingInstant(boardingAt: string | null | undefined): string | null {
  return boardingAt ? `${boardingAt}+03:00` : null;
}

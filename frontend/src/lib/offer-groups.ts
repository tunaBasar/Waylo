import type { FlightOffer } from '@/lib/flight';
import type { AvailableOffer } from '@/lib/hotel-stay';

export interface FlightGroup { key: string; offers: FlightOffer[] }
export interface RoomGroup { roomTypeId: string; offers: AvailableOffer[] }

export const flightGroupKey = (o: FlightOffer) => [o.supplier, o.flightNumber, o.departureTime, o.arrivalTime].join('|');

/** APP-HOME-CONTRACT 2.1: one group per flight, offers cheapest first, groups in first-seen order. */
export function groupFlights(offers: FlightOffer[]): FlightGroup[] {
  const map = new Map<string, FlightOffer[]>();
  for (const o of offers) {
    const k = flightGroupKey(o);
    const list = map.get(k);
    if (list) list.push(o); else map.set(k, [o]);
  }
  return [...map].map(([key, list]) => ({ key, offers: [...list].sort((a, b) => a.totalAmount - b.totalAmount) }));
}

/** First (cheapest) offer of each flight group, for counting flights instead of offers. */
export const oneOfEach = (offers: FlightOffer[]): FlightOffer[] => groupFlights(offers).map(g => g.offers[0]);

/** APP-HOME-CONTRACT 2.2: one group per room type, rate plans cheapest first, groups by cheapest rate. */
export function groupRooms(offers: AvailableOffer[]): RoomGroup[] {
  const map = new Map<string, AvailableOffer[]>();
  for (const o of offers) {
    const list = map.get(o.roomTypeId);
    if (list) list.push(o); else map.set(o.roomTypeId, [o]);
  }
  return [...map].map(([roomTypeId, list]) => ({ roomTypeId, offers: [...list].sort((a, b) => a.totalAmount - b.totalAmount) }))
    .sort((a, b) => a.offers[0].totalAmount - b.offers[0].totalAmount);
}

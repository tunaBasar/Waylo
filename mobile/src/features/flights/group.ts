import type { FlightOffer } from '@/api';
import { baggageText, refundText, totalDurationText } from '@/features/flights/duffel';
import { fmtLocal, money } from '@/features/format';

/** "06:30" from an offer time (local wall clock, no date: the list header carries the date). */
export const clockText = (iso: string): string => { const t = fmtLocal(iso); const m = t.match(/(\d{2}:\d{2})$/); return m ? m[1] : t; };

/** Short stop line for the card: "Direkt" or "1 aktarma" (the detail screen lists the airports). */
export function shortStopsText(o: Pick<FlightOffer, 'segments' | 'stops'>): string {
  const n = o.segments && o.segments.length > 1 ? o.segments.length - 1 : o.stops ?? 0;
  return n > 0 ? `${n} aktarma` : 'Aktarmasız';
}

/** Journey time for the card line, e.g. "1 sa 25 dk". */
export const cardDurationText = (o: FlightOffer): string => totalDurationText(o);

/** Screen reader part of a multi-option card: "2 seçenek, en düşük ₺1.800,00 kişi başı" (group is cheapest first). */
export const groupA11yText = (group: FlightOffer[]): string =>
  `${group.length} seçenek, en düşük ${money(group[0].totalAmount, group[0].currency)} kişi başı`;

/** APP-HOME-CONTRACT 2.1: one card per flight. Offers of the same flight (other cabin or fare brand) share a group. */
export const groupKey = (o: FlightOffer): string => `${o.supplier}|${o.flightNumber}|${o.departureTime}|${o.arrivalTime}`;

/** One offer (the cheapest) per flight: for counts such as "6 uçuş" and the airline chips. */
export const oneOfferPerFlight = (offers: FlightOffer[]): FlightOffer[] => groupOffers(offers).map((g) => g[0]);

/** Groups keep the order of their first offer; the options inside a group are cheapest first. */
export function groupOffers(offers: FlightOffer[]): FlightOffer[][] {
  const map = new Map<string, FlightOffer[]>();
  for (const o of offers) {
    const k = groupKey(o);
    const g = map.get(k);
    if (g) g.push(o); else map.set(k, [o]);
  }
  return [...map.values()].map((g) => [...g].sort((a, b) => a.totalAmount - b.totalAmount));
}

/** "Son 3 koltuk" only when the cheapest option has 1..9 seats left. */
export function seatsLeftText(o: FlightOffer): string | null {
  const n = o.availableSeats;
  return n != null && n >= 1 && n <= 9 ? `Son ${n} koltuk` : null;
}

const CABIN: Record<string, string> = { ECONOMY: 'Ekonomi', BUSINESS: 'Business', PREMIUM_ECONOMY: 'Premium Ekonomi', FIRST: 'First' };

/** "Ekonomi", "Ekonomi · Flex" when the offer carries a fare brand name. */
export function optionLabel(o: FlightOffer): string {
  const brand = (o as FlightOffer & { fareBrandName?: string | null }).fareBrandName;
  const cabin = CABIN[o.cabin] ?? o.cabin;
  return brand ? `${cabin} · ${brand}` : cabin;
}

/** The main known difference of an option: baggage, else refund. */
export function optionDetail(o: FlightOffer): string | null {
  return baggageText(o.baggage) ?? refundText(o.refund);
}

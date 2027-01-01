
import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;
import type { FlightOffer } from '@/api';
import { baggageText, refundText, totalDurationText } from '@/features/flights/duffel';
import { fmtLocal, money } from '@/features/format';
import { priceNoteText, withServiceFee } from '@/features/flights/passengers';

/** "06:30" from an offer time (local wall clock, no date: the list header carries the date). */
/** i6: the airport's own hour when the server sends it, else the instant read in Turkish time. */
export const depOf = (o: { departureLocal?: string | null; departureTime: string }): string => o.departureLocal || o.departureTime;
export const arrOf = (o: { arrivalLocal?: string | null; arrivalTime: string }): string => o.arrivalLocal || o.arrivalTime;
export const clockText = (iso: string): string => { const t = fmtLocal(iso); const m = t.match(/(\d{2}:\d{2})$/); return m ? m[1] : t; };

/** Short stop line for the card: "Direkt" or "1 aktarma" (the detail screen lists the airports). */
export function shortStopsText(o: Pick<FlightOffer, 'segments' | 'stops'>, t: TFn = trT): string {
  const n = o.segments && o.segments.length > 1 ? o.segments.length - 1 : o.stops ?? 0;
  return n > 0 ? t('{count} aktarma', { count: n }) : t('Aktarmasız');
}

/** Journey time for the card line, e.g. "1 sa 25 dk". */
export const cardDurationText = (o: FlightOffer, t: TFn = trT): string => totalDurationText(o, t);

/**
 * Screen reader part of a multi-option card: "2 seçenek, en düşük ₺1.800,00 kişi başı" (group is cheapest first). A mixed
 * party (D124) hears the group total of the cheapest option with its party line: "2 seçenek, en düşük ₺4.672,25, 2 yetişkin, 1 çocuk için".
 */
export const groupA11yText = (group: FlightOffer[], t: TFn = trT, partyLine?: string | null, feePerPax = 0): string => {
  const o = group[0];
  // 7.7: the same amount and note as the card face, so the spoken price carries the service fee too
  const group1 = typeof o.groupTotal === 'number' ? withServiceFee(o.groupTotal, feePerPax, (o.adults ?? 1) + (o.children ?? 0), o.currency) : withServiceFee(o.totalAmount, feePerPax, 1, o.currency);
  const text = partyLine
    ? t('{count} seçenek, en düşük {price}, {party}', { count: group.length, price: money(group1, o.currency), party: partyLine })
    : t('{count} seçenek, en düşük {price} kişi başı', { count: group.length, price: money(withServiceFee(o.totalAmount, feePerPax, 1, o.currency), o.currency) });
  return priceNoteText(text, feePerPax, o.currency, t);
};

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
export function seatsLeftText(o: FlightOffer, t: TFn = trT): string | null {
  const n = o.availableSeats;
  return n != null && n >= 1 && n <= 9 ? t('Son {count} koltuk', { count: n }) : null;
}

const CABIN: Record<string, string> = { ECONOMY: t('Ekonomi'), BUSINESS: t('Business'), PREMIUM_ECONOMY: t('Premium Ekonomi'), FIRST: t('First') };

/** "Ekonomi", "Ekonomi · Flex" when the offer carries a fare brand name. */
export function optionLabel(o: FlightOffer, t: TFn = trT): string {
  const brand = (o as FlightOffer & { fareBrandName?: string | null }).fareBrandName;
  const cabin = t(CABIN[o.cabin] ?? o.cabin);
  return brand ? `${cabin} · ${brand}` : cabin;
}

/** The main known difference of an option: baggage, else refund. */
export function optionDetail(o: FlightOffer, t: TFn = trT, locale = 'tr-TR'): string | null {
  return baggageText(o.baggage, t) ?? refundText(o.refund, t, locale);
}

/**
 * i2-aile-3 (twin of web lib/offer-groups sameNumberOtherTime): head offer ids of the groups whose flight number stands
 * in the list again with another time, so the card says so.
 */
export function sameNumberOtherTime(groups: FlightOffer[][]): Set<string> {
  const byNumber = new Map<string, FlightOffer[][]>();
  for (const g of groups) {
    const n = g[0]?.flightNumber;
    if (!n) continue;
    byNumber.set(n, [...(byNumber.get(n) ?? []), g]);
  }
  return new Set([...byNumber.values()].filter((list) => list.length > 1).flat().map((g) => g[0].offerId));
}

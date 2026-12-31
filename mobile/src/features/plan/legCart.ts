/** Which offers of a planner flight leg are already in the cart (display only, CUSTOMER-EXTRAS-CONTRACT.md section 5). */
import type { CartItem, CartTrip } from '@/api';
import { trT, type TFn } from '@/i18n/i18n';
import { fmtLocal } from '@/features/format';
import { passengerCountText, tripPassengers } from '@/features/flights/passengers';
import { cabinLabel } from '@/features/results/filters';

/** The departure's local day (YYYY-MM-DD) and time (HH:mm), as the customer sees it via fmtLocal. */
export function localDayTime(iso: string): { day: string; time: string } | null {
  const m = fmtLocal(iso).match(/^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}:\d{2})$/);
  return m ? { day: `${m[3]}-${m[2]}-${m[1]}`, time: m[4] } : null;
}

export function tripOf(departure: { flightNumber: string; departureTime: string; cabin?: string }, passengers?: number): CartTrip | null {
  const d = localDayTime(departure.departureTime);
  if (!d) return null;
  return { flightNumber: departure.flightNumber, departureDate: d.day, ...(departure.cabin ? { cabin: departure.cabin } : {}), ...(passengers ? { passengers } : {}) };
}

export interface LegOffer { offerId: string; flightNumber: string; departureTime: string; cabin?: string }


/** Same offer id, or same flight number + day + cabin (old items without a cabin match by flight number and day only). */
const sameTrip = (i: CartItem, o: LegOffer): boolean => {
  if (i.vertical !== 'FLIGHT') return false;
  if (i.request.offerId === o.offerId) return true;
  const t = tripOf(o);
  if (!t || !i.trip) return false;
  if (i.trip.flightNumber !== t.flightNumber || i.trip.departureDate !== t.departureDate) return false;
  return !i.trip.cabin || !o.cabin || i.trip.cabin === o.cabin;
};

/** True when this offer is in the cart. */
export const offerInCart = (items: CartItem[], offer: LegOffer): boolean => items.some((i) => sameTrip(i, offer));

/** Sum of the cart items that match an offer of this leg (display only). Null when none. */
export function legCartTotal(items: CartItem[], offers: LegOffer[]): { total: number; currency: string } | null {
  let total = 0;
  let currency: string | null = null;
  let found = false;
  for (const i of items) {
    if (!offers.some((o) => sameTrip(i, o))) continue;
    found = true;
    total += i.amount ?? 0;
    currency = currency ?? i.currency;
  }
  return found ? { total, currency: currency ?? 'TRY' } : null;
}

/** "Sepette: WD5335 11:45 Ekonomi" (", 2 yolcu" for a group, old trips without a count mean 1), one entry per matching cart item. Null when none. */
export function legInCart(items: CartItem[], offers: LegOffer[], t: TFn = trT): { text: string } | null {
  const parts: string[] = [];
  for (const i of items) {
    const offer = offers.find((o) => sameTrip(i, o));
    if (!offer) continue;
    const d = localDayTime(offer.departureTime);
    const cabin = i.trip?.cabin ?? offer.cabin;
    const count = tripPassengers(i.trip);
    parts.push(`${offer.flightNumber}${d ? ` ${d.time}` : ''}${cabin ? ` ${t(cabinLabel(cabin))}` : ''}${count > 1 ? `, ${passengerCountText(count, t)}` : ''}`);
  }
  return parts.length ? { text: t('Sepette: {items}', { items: parts.join(', ') }) } : null;
}

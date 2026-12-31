/** Optional seat choice per flight passenger (FLIGHT-SUPPLIER-CONTRACT.md section 10.5). Pure helpers, unit tested. */

import { trT, type TFn } from '@/i18n/i18n';
export interface AvailableSeat {
  id: string;
  flightNumber: string;
  seatNumber: string;
  seatType: string;
  price: number;
  available: boolean;
}

/** Free seats of the offered cabin, sorted by row then letter. */
export function seatsForCabin(seats: AvailableSeat[], cabin: string): AvailableSeat[] {
  return seats
    .filter((s) => s.available && s.seatType === cabin)
    .sort((a, b) => {
      const ra = parseInt(a.seatNumber, 10);
      const rb = parseInt(b.seatNumber, 10);
      return ra - rb || a.seatNumber.localeCompare(b.seatNumber);
    });
}

/** Seats a passenger may pick: priced at most the per-passenger price (a dearer seat fails with FARE_CHANGED). */
export function seatsUpToPrice(seats: AvailableSeat[], maxPrice: number): AvailableSeat[] {
  return seats.filter((s) => s.price <= maxPrice);
}

/** A seat chosen for another passenger (index) is not selectable. '' means "Otomatik". */
export function seatTakenByOther(chosen: string[], index: number, seatNumber: string): boolean {
  return chosen.some((s, i) => i !== index && s !== '' && s === seatNumber);
}

/** The seats offered to passengers of an offer. */
export function allowedSeats(seats: AvailableSeat[], cabin: string, perPassengerPrice: number): AvailableSeat[] {
  return seatsUpToPrice(seatsForCabin(seats, cabin), perPassengerPrice);
}

/** Chosen seats resized to `count`; missing entries mean automatic ''. */
export function seatsFor(count: number, cur: string[]): string[] {
  return Array.from({ length: count }, (_, i) => cur[i] ?? '');
}

/** Chip label: "Koltuk 12A, 1.650,00 TL" or "2. yolcu koltuk 12A, 1.650,00 TL" for groups. */
export function seatChipLabel(seatNumber: string, priceText: string, passengerIndex: number, passengers: number, t: TFn = trT): string {
  return passengers > 1 ? t('{number}. yolcu koltuk {seat}, {price}', { number: passengerIndex + 1, seat: seatNumber, price: priceText }) : t('Koltuk {seat}, {price}', { seat: seatNumber, price: priceText });
}

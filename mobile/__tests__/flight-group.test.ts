import type { FlightOffer } from '../src/api';
import { clockText, groupA11yText, groupKey, groupOffers, oneOfferPerFlight, optionLabel, seatsLeftText, shortStopsText } from '../src/features/flights/group';

const offer = (p: Partial<FlightOffer>): FlightOffer => ({
  offerId: 'o', supplier: 'MOCK', airline: 'SunExpress', flightNumber: 'WD7353', departureAirport: 'IST', arrivalAirport: 'BJV',
  departureTime: '2026-12-19T08:00:00', arrivalTime: '2026-12-19T09:15:00', cabin: 'ECONOMY', currency: 'TRY', totalAmount: 1800, availableSeats: 20,
  ...p,
} as FlightOffer);

describe('flight groups (APP-HOME-CONTRACT 2.1)', () => {
  it('puts the cabins of one flight into one group, cheapest first', () => {
    const g = groupOffers([offer({ offerId: 'b', cabin: 'BUSINESS', totalAmount: 4500 }), offer({ offerId: 'e', totalAmount: 1800 })]);
    expect(g).toHaveLength(1);
    expect(g[0].map((o) => o.offerId)).toEqual(['e', 'b']);
  });
  it('keeps different flights, times or suppliers apart', () => {
    const g = groupOffers([offer({ offerId: '1' }), offer({ offerId: '2', flightNumber: 'WD7355' }), offer({ offerId: '3', arrivalTime: '2026-12-19T09:30:00' }), offer({ offerId: '4', supplier: 'DUFFEL' })]);
    expect(g).toHaveLength(4);
    expect(groupKey(offer({}))).toBe('MOCK|WD7353|2026-12-19T08:00:00|2026-12-19T09:15:00');
  });
  it('keeps the list order of the groups (sorted list stays sorted by cheapest option)', () => {
    const g = groupOffers([offer({ offerId: 'x', flightNumber: 'A1', totalAmount: 900 }), offer({ offerId: 'e', totalAmount: 1800 }), offer({ offerId: 'y', flightNumber: 'A1', totalAmount: 3000 })]);
    expect(g.map((x) => x[0].offerId)).toEqual(['x', 'e']);
  });
  it('labels cabins in Turkish with the fare brand', () => {
    expect(optionLabel(offer({ cabin: 'ECONOMY' }))).toBe('Ekonomi');
    expect(optionLabel(offer({ cabin: 'PREMIUM_ECONOMY' }))).toBe('Premium Ekonomi');
    expect(optionLabel(offer({ cabin: 'BUSINESS' }))).toBe('Business');
    expect(optionLabel(offer({ cabin: 'FIRST' }))).toBe('First');
    expect(optionLabel({ ...offer({}), fareBrandName: 'Flex' } as FlightOffer)).toBe('Ekonomi · Flex');
  });
  it('reads a multi-option card as "N seçenek, en düşük … kişi başı" without a cabin', () => {
    const g = groupOffers([offer({ offerId: 'b', cabin: 'BUSINESS', totalAmount: 4500 }), offer({ offerId: 'e', totalAmount: 1800 })])[0];
    const t = groupA11yText(g);
    expect(t).toMatch(/^2 seçenek, en düşük .*1\.800.* kişi başı$/);
    expect(t).not.toMatch(/Ekonomi|Business/);
  });
  it('writes card times without the date and a short stop line', () => {
    expect(clockText('2026-12-19T06:30:00')).toBe('06:30');
    expect(shortStopsText({ segments: null, stops: 0 })).toBe('Aktarmasız');
    expect(shortStopsText({ segments: [{}, {}] as never, stops: null })).toBe('1 aktarma');
  });
  it('counts flights, not offers (one offer per flight, the cheapest)', () => {
    const list = oneOfferPerFlight([offer({ offerId: 'b', cabin: 'BUSINESS', totalAmount: 4500 }), offer({ offerId: 'e', totalAmount: 1800 }), offer({ offerId: 'x', flightNumber: 'A1' })]);
    expect(list.map((o) => o.offerId)).toEqual(['e', 'x']);
  });
  it('shows "Son N koltuk" only for 1..9 seats', () => {
    expect(seatsLeftText(offer({ availableSeats: 3 }))).toBe('Son 3 koltuk');
    expect(seatsLeftText(offer({ availableSeats: 9 }))).toBe('Son 9 koltuk');
    expect(seatsLeftText(offer({ availableSeats: 10 }))).toBeNull();
    expect(seatsLeftText(offer({ availableSeats: 0 }))).toBeNull();
  });
});

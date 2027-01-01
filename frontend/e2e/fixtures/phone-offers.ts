/** Browser-only fixtures of the phone width spec: a one-stop DUFFEL flight in two cabins (a "2 seçenek" card), as FRA-AYT. */
const seg = (no: string, from: string, to: string, dep: string, arr: string) => ({ flightNumber: no, carrierName: 'Lufthansa', carrierIata: 'LH', departureAirport: from, arrivalAirport: to, departureTime: dep, arrivalTime: arr });

const base = {
  supplier: 'DUFFEL', flightNumber: 'OS0222', airline: 'Lufthansa', departureAirport: 'FRA', arrivalAirport: 'AYT',
  departureTime: '2027-01-31T08:50:00+01:00', arrivalTime: '2027-01-31T19:40:00+03:00', currency: 'TRY', availableSeats: null,
  expiresAt: '2099-01-01T00:00:00Z', adults: 2, children: 2, infants: 0, childFare: null, stops: 1, international: true, testMode: true,
  airlineLogoUrl: 'https://assets.duffel.com/img/airlines/for-light-background/full-color-logo/LH.svg',
  baggage: { carryOn: 1, checked: 1 }, refund: { allowed: false, penaltyTry: null }, change: { allowed: true, penaltyTry: 1200 },
  segments: [seg('OS0222', 'FRA', 'VIE', '2027-01-31T08:50:00+01:00', '2027-01-31T10:05:00+01:00'), seg('OS0851', 'VIE', 'AYT', '2027-01-31T15:20:00+01:00', '2027-01-31T19:40:00+03:00')],
};

export const PHONE_OFFERS = [
  { ...base, offerId: 'DFL.off_phone_1', cabin: 'ECONOMY', totalAmount: 13814.38, groupTotal: 55257.52 },
  { ...base, offerId: 'DFL.off_phone_2', cabin: 'BUSINESS', totalAmount: 31990.1, groupTotal: 127960.4 },
];

/** The calendar knows only our own flights: no price on the days the DUFFEL airlines fly (persona i6, "Uçuş yok"). */
export const PHONE_FARE_DAYS = ['2027-01-28', '2027-01-29', '2027-01-30', '2027-01-31', '2027-02-01', '2027-02-02', '2027-02-03']
  .map(date => ({ date, minPrice: null, currency: null, flights: 0 }));

/** Answer of a mocked API call: flight offers, the fare calendar, else an empty list. */
export function phoneApiData(url: string): unknown {
  if (url.includes('/api/flight-offers/calendar')) return PHONE_FARE_DAYS;
  if (url.includes('/api/flight-offers?')) return PHONE_OFFERS;
  return [];
}

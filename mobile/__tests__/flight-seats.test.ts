import { flightPassengersRequest, type FlightPassengerForm } from '@/features/flights/passengers';
import { allowedSeats, seatChipLabel, seatsFor, seatsForCabin, seatsUpToPrice, seatTakenByOther, type AvailableSeat } from '@/features/flights/seats';

const seat = (seatNumber: string, over: Partial<AvailableSeat> = {}): AvailableSeat => ({
  id: seatNumber, flightNumber: 'WD5335', seatNumber, seatType: 'ECONOMY', price: 1650, available: true, ...over,
});
const form = (first: string, id: string): FlightPassengerForm => ({ firstName: first, lastName: 'Veli', identityType: 'TCKN', identityNumber: id, nationality: '' });

describe('seat filters', () => {
  it('keeps free seats of the offered cabin sorted by row then letter', () => {
    const list = [seat('12B'), seat('2A'), seat('12A'), seat('3C', { seatType: 'BUSINESS' }), seat('4A', { available: false })];
    expect(seatsForCabin(list, 'ECONOMY').map((s) => s.seatNumber)).toEqual(['2A', '12A', '12B']);
  });

  it('keeps seats priced at most the per-passenger price', () => {
    const list = [seat('1A', { price: 1650 }), seat('1B', { price: 1500 }), seat('1C', { price: 1700 })];
    expect(seatsUpToPrice(list, 1650).map((s) => s.seatNumber)).toEqual(['1A', '1B']);
    expect(allowedSeats([...list, seat('2A', { seatType: 'BUSINESS' })], 'ECONOMY', 1600).map((s) => s.seatNumber)).toEqual(['1B']);
  });

  it('marks a seat taken only by another passenger', () => {
    expect(seatTakenByOther(['12A', ''], 1, '12A')).toBe(true);
    expect(seatTakenByOther(['12A', ''], 0, '12A')).toBe(false);
    expect(seatTakenByOther(['', ''], 1, '12A')).toBe(false);
  });

  it('resizes chosen seats and builds labels', () => {
    expect(seatsFor(3, ['1A'])).toEqual(['1A', '', '']);
    expect(seatsFor(1, ['1A', '2B'])).toEqual(['1A']);
    expect(seatChipLabel('12A', '1.650,00 TL', 1, 2)).toBe('2. yolcu koltuk 12A, 1.650,00 TL');
    expect(seatChipLabel('12A', '1.650,00 TL', 0, 1)).toBe('Koltuk 12A, 1.650,00 TL');
  });
});

describe('flightPassengersRequest seats', () => {
  const list = [form('Ali', '10000000146'), form('Ayşe', '10000000146')];

  it('adds seatNumber only for passengers who chose one', () => {
    const req = flightPassengersRequest(list, ['12A', '']);
    expect(req[0].seatNumber).toBe('12A');
    expect('seatNumber' in req[1]).toBe(false);
  });

  it('keeps the old shape without seats', () => {
    const req = flightPassengersRequest(list);
    expect(req.every((p) => !('seatNumber' in p))).toBe(true);
    expect(req).toEqual(flightPassengersRequest(list, ['', '']));
    expect(req[0].firstName).toBe('Ali');
  });
});

import {
  assignSeat, buildCabins, cabinPriceText, nextPassengerWithoutSeat, parseSeatNumber, passengerSeatText, seatA11yLabel, seatCellSize,
  seatOwner, seatPosition, seatState, splitAisle, type MapSeat, type SeatCell,
} from '@/features/flights/seatMap';

const seat = (seatNumber: string, over: Partial<MapSeat> = {}): MapSeat => ({ seatNumber, seatType: 'ECONOMY', price: 1980, available: true, ...over });

describe('seat map layout', () => {
  it('parses row and letter', () => {
    expect(parseSeatNumber('12A')).toEqual({ row: 12, letter: 'A' });
    expect(parseSeatNumber(' 3c ')).toEqual({ row: 3, letter: 'C' });
    expect(parseSeatNumber('A12')).toBeNull();
  });

  it('puts the aisle after the first half', () => {
    expect(splitAisle(['A', 'B', 'C', 'D'])).toEqual([['A', 'B'], ['C', 'D']]);
    expect(splitAisle(['A', 'B', 'C', 'D', 'E', 'F'])).toEqual([['A', 'B', 'C'], ['D', 'E', 'F']]);
    expect(splitAisle(['A', 'C'])).toEqual([['A'], ['C']]);
  });

  it('derives window, middle and aisle from the position', () => {
    const [l, r] = splitAisle(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(['A', 'B', 'C', 'D', 'E', 'F'].map((x) => seatPosition(x, l, r))).toEqual(['window', 'middle', 'aisle', 'aisle', 'middle', 'window']);
    expect(seatPosition('A', ['A'], ['C'])).toBe('window');
  });

  it('builds one block per cabin ordered by row with gaps for missing seats', () => {
    const cabins = buildCabins([
      seat('4B'), seat('3A'), seat('3B'), seat('3C'), seat('3D'), seat('4A'), seat('4D'),
      seat('1A', { seatType: 'BUSINESS', price: 4950 }), seat('1C', { seatType: 'BUSINESS', price: 4950 }), seat('x1'),
    ]);
    expect(cabins.map((c) => c.seatType)).toEqual(['BUSINESS', 'ECONOMY']);
    expect(cabins[0].leftLetters).toEqual(['A']);
    expect(cabins[0].rightLetters).toEqual(['C']);
    const eco = cabins[1];
    expect(eco.rows.map((r) => r.row)).toEqual([3, 4]);
    expect(eco.rows[1].left.map((c) => c?.letter ?? null)).toEqual(['A', 'B']);
    expect(eco.rows[1].right.map((c) => c?.letter ?? null)).toEqual([null, 'D']);
  });

  it('shows one cabin price or a range', () => {
    const fmt = (v: number) => `₺${v}`;
    expect(cabinPriceText({ minPrice: 1980, maxPrice: 1980 }, fmt)).toBe('₺1980');
    expect(cabinPriceText({ minPrice: 1980, maxPrice: 2200 }, fmt)).toBe('₺1980 - ₺2200');
  });

  it('fits a 3-3 cabin in a 360 dp phone at 44 or more', () => {
    expect(seatCellSize(310, 6, 28, 4, 44, 52)).toBeGreaterThanOrEqual(44);
    expect(seatCellSize(1000, 4, 28, 4, 44, 52)).toBe(52);
    expect(seatCellSize(0, 6, 28, 4, 44, 52)).toBe(44);
  });
});

describe('seat map states', () => {
  const allowed = new Set(['3A', '3B']);
  it('orders mine, other, occupied, not allowed, free', () => {
    const chosen = ['3A', '3B'];
    expect(seatState(seat('3A'), 0, chosen, allowed)).toBe('mine');
    expect(seatState(seat('3B'), 0, chosen, allowed)).toBe('other');
    expect(seatState(seat('5A', { available: false }), 0, chosen, allowed)).toBe('occupied');
    expect(seatState(seat('6A'), 0, chosen, allowed)).toBe('notAllowed');
    expect(seatState(seat('3B'), 0, ['', ''], allowed)).toBe('free');
    expect(seatOwner(chosen, '3B')).toBe(1);
    expect(seatOwner(['', ''], '')).toBe(-1);
  });

  it('moves to the next passenger without a seat', () => {
    expect(nextPassengerWithoutSeat(['3A', '', ''], 0)).toBe(1);
    expect(nextPassengerWithoutSeat(['', '3B', '3C'], 2)).toBe(0);
    expect(nextPassengerWithoutSeat(['3A', '3B'], 1)).toBe(1);
    expect(nextPassengerWithoutSeat(['3A'], 0)).toBe(0);
  });

  it('assigns a seat to one passenger only', () => {
    expect(assignSeat(['', '3B'], 0, '3A')).toEqual(['3A', '3B']);
    expect(assignSeat(['3A', '3B'], 1, '')).toEqual(['3A', '']);
  });

  it('labels seats for screen readers', () => {
    const [cabin] = buildCabins([seat('4A'), seat('4B'), seat('4C'), seat('4D')]);
    const cell = cabin.rows[0].left[0] as SeatCell;
    expect(seatA11yLabel(cell, '₺1.980', 'free', -1, 1)).toBe('Koltuk 4A, pencere kenarı, ekonomi, ₺1.980, boş');
    expect(seatA11yLabel(cabin.rows[0].left[1] as SeatCell, '₺1.980', 'other', 1, 2)).toBe('Koltuk 4B, koridor kenarı, ekonomi, ₺1.980, 2. yolcunun seçimi');
    expect(seatA11yLabel(cell, '₺1.980', 'occupied', -1, 1)).toContain(', dolu');
    expect(passengerSeatText(0, '')).toBe('1. yolcu · Otomatik');
    expect(passengerSeatText(1, '4A')).toBe('2. yolcu · 4A');
  });
});

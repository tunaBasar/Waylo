/**
 * Pure layout helpers of the flight seat map (SEAT-MAP-CONTRACT.md). No imports so the app copy
 * (mobile/src/features/flights/seatMap.ts) stays identical and node-testable.
 */
export interface MapSeat {
  seatNumber: string;
  seatType: string;
  price: number;
  available: boolean;
}

export type SeatPosition = 'window' | 'middle' | 'aisle';
export type SeatState = 'free' | 'mine' | 'other' | 'occupied' | 'notAllowed';

export interface SeatCell<S extends MapSeat = MapSeat> {
  seat: S;
  row: number;
  letter: string;
  position: SeatPosition;
}

export interface CabinRow<S extends MapSeat = MapSeat> {
  row: number;
  /** Cells left of the aisle, null where the row has no seat in that column. */
  left: (SeatCell<S> | null)[];
  right: (SeatCell<S> | null)[];
}

export interface Cabin<S extends MapSeat = MapSeat> {
  seatType: string;
  leftLetters: string[];
  rightLetters: string[];
  rows: CabinRow<S>[];
  minPrice: number;
  maxPrice: number;
}

/** "12A" -> { row: 12, letter: 'A' }; null when it is not row digits plus letters. */
export function parseSeatNumber(seatNumber: string): { row: number; letter: string } | null {
  const m = /^(\d+)([A-Za-z]+)$/.exec(seatNumber.trim());
  if (!m) return null;
  return { row: parseInt(m[1], 10), letter: m[2].toUpperCase() };
}

/** Aisle after the first half (ceil): AB|CD, ABC|DEF, A|C. */
export function splitAisle(letters: string[]): [string[], string[]] {
  const at = Math.ceil(letters.length / 2);
  return [letters.slice(0, at), letters.slice(at)];
}

/** Window at the outer columns, aisle next to the aisle, middle otherwise. */
export function seatPosition(letter: string, leftLetters: string[], rightLetters: string[]): SeatPosition {
  const all = [...leftLetters, ...rightLetters];
  const i = all.indexOf(letter);
  if (i === 0 || i === all.length - 1) return 'window';
  if (i === leftLetters.length - 1 || i === leftLetters.length) return 'aisle';
  return 'middle';
}

/** Cabin blocks per seat type, ordered by their first row; rows and letters sorted. */
export function buildCabins<S extends MapSeat>(seats: S[]): Cabin<S>[] {
  const groups = new Map<string, { seat: S; row: number; letter: string }[]>();
  for (const seat of seats) {
    const p = parseSeatNumber(seat.seatNumber);
    if (!p) continue;
    const g = groups.get(seat.seatType) ?? [];
    g.push({ seat, ...p });
    groups.set(seat.seatType, g);
  }
  const cabins: Cabin<S>[] = [];
  for (const [seatType, list] of groups) {
    const letters = [...new Set(list.map((x) => x.letter))].sort();
    const [leftLetters, rightLetters] = splitAisle(letters);
    const rowNos = [...new Set(list.map((x) => x.row))].sort((a, b) => a - b);
    const cell = (row: number, letter: string): SeatCell<S> | null => {
      const hit = list.find((x) => x.row === row && x.letter === letter);
      return hit ? { seat: hit.seat, row, letter, position: seatPosition(letter, leftLetters, rightLetters) } : null;
    };
    const prices = list.map((x) => x.seat.price);
    cabins.push({
      seatType, leftLetters, rightLetters,
      rows: rowNos.map((row) => ({ row, left: leftLetters.map((l) => cell(row, l)), right: rightLetters.map((l) => cell(row, l)) })),
      minPrice: Math.min(...prices),
      maxPrice: Math.max(...prices),
    });
  }
  return cabins.sort((a, b) => (a.rows[0]?.row ?? 0) - (b.rows[0]?.row ?? 0));
}

/** Index of the passenger holding a seat, -1 when nobody. '' means automatic. */
export function seatOwner(chosen: string[], seatNumber: string): number {
  return chosen.findIndex((s) => s !== '' && s === seatNumber);
}

/** State of a seat for the active passenger. */
export function seatState(seat: MapSeat, active: number, chosen: string[], allowed: ReadonlySet<string>): SeatState {
  const owner = seatOwner(chosen, seat.seatNumber);
  if (owner === active) return 'mine';
  if (owner >= 0) return 'other';
  if (!seat.available) return 'occupied';
  if (!allowed.has(seat.seatNumber)) return 'notAllowed';
  return 'free';
}

/** After a pick: the next passenger (cyclic, after `current`) without a seat; `current` when everyone has one. */
export function nextPassengerWithoutSeat(chosen: string[], current: number): number {
  const n = chosen.length;
  for (let k = 1; k <= n; k += 1) {
    const i = (current + k) % n;
    if (i !== current && chosen[i] === '') return i;
  }
  return current;
}

/** Chosen seats with `seat` given to passenger `index` (and taken from nobody else: the map disables others' seats). */
export function assignSeat(chosen: string[], index: number, seat: string): string[] {
  return chosen.map((s, i) => (i === index ? seat : s));
}

export const SEAT_TYPE_LABEL: Record<string, string> = { ECONOMY: 'Ekonomi', BUSINESS: 'Business' };
export const seatTypeLabel = (t: string): string => SEAT_TYPE_LABEL[t] ?? t;

const POSITION_TEXT: Record<SeatPosition, string> = { window: 'pencere kenarı', aisle: 'koridor kenarı', middle: 'orta' };

/** Cabin price line: one price or "min - max". */
export function cabinPriceText(cabin: Pick<Cabin, 'minPrice' | 'maxPrice'>, fmt: (v: number) => string): string {
  return cabin.minPrice === cabin.maxPrice ? fmt(cabin.minPrice) : `${fmt(cabin.minPrice)} - ${fmt(cabin.maxPrice)}`;
}

/** State words of the accessibility label. */
export function seatStateText(state: SeatState, owner: number, passengers: number): string {
  switch (state) {
    case 'mine': return passengers > 1 ? `${owner + 1}. yolcu için seçili` : 'seçiminiz';
    case 'other': return `${owner + 1}. yolcunun seçimi`;
    case 'occupied': return 'dolu';
    case 'notAllowed': return 'bu tarifeye dahil değil';
    default: return 'boş';
  }
}

/** "Koltuk 4A, pencere kenarı, ekonomi, ₺1.980, boş". */
export function seatA11yLabel(cell: SeatCell, priceText: string, state: SeatState, owner: number, passengers: number): string {
  return `Koltuk ${cell.seat.seatNumber}, ${POSITION_TEXT[cell.position]}, ${seatTypeLabel(cell.seat.seatType).toLocaleLowerCase('tr-TR')}, ${priceText}, ${seatStateText(state, owner, passengers)}`;
}

/** Seat cell size that fits `columns` seats plus the aisle in `width`, clamped to [min, max]. */
export function seatCellSize(width: number, columns: number, aisle: number, gap: number, min: number, max: number): number {
  if (columns <= 0 || width <= 0) return min;
  const gaps = gap * Math.max(0, columns - 2);
  return Math.max(min, Math.min(max, Math.floor((width - aisle - gaps) / columns)));
}

/** Passenger tab text: "1. yolcu · 4A" or "1. yolcu · Otomatik". */
export function passengerSeatText(index: number, seat: string): string {
  return `${index + 1}. yolcu · ${seat || 'Otomatik'}`;
}

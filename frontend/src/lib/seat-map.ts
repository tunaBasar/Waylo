/**
 * Pure layout helpers of the flight seat map (SEAT-MAP-CONTRACT.md). No imports so the app copy
 * (mobile/src/features/flights/seatMap.ts) stays identical and node-testable.
 * DECISIONS-3112-CONTRACT 9.3: text functions take `t` last; the inline default keeps the Turkish output.
 */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);
/** Lower case of a label: Turkish rules for the Turkish default, plain for a translated one. */
const lower = (s: string, t: TFn): string => (t === trT ? s.toLocaleLowerCase('tr-TR') : s.toLowerCase());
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
export function seatState(seat: Pick<MapSeat, 'seatNumber' | 'available'>, active: number, chosen: string[], allowed: ReadonlySet<string>): SeatState {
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

export const SEAT_TYPE_LABEL: Record<string, string> = { ECONOMY: 'Ekonomi', PREMIUM_ECONOMY: 'Premium Ekonomi', BUSINESS: 'Business', FIRST: 'First' };
export const seatTypeLabel = (t: string): string => SEAT_TYPE_LABEL[t] ?? t;

const POSITION_TEXT: Record<SeatPosition, string> = { window: trT('pencere kenarı'), aisle: trT('koridor kenarı'), middle: trT('orta') };

/** Cabin price line: one price or "min - max". */
export function cabinPriceText(cabin: Pick<Cabin, 'minPrice' | 'maxPrice'>, fmt: (v: number) => string): string {
  return cabin.minPrice === cabin.maxPrice ? fmt(cabin.minPrice) : `${fmt(cabin.minPrice)} - ${fmt(cabin.maxPrice)}`;
}

/** State words of the accessibility label. */
export function seatStateText(state: SeatState, owner: number, passengers: number, t: TFn = trT): string {
  switch (state) {
    case 'mine': return passengers > 1 ? t('{number}. yolcu için seçili', { number: owner + 1 }) : t('seçiminiz');
    case 'other': return t('{number}. yolcunun seçimi', { number: owner + 1 });
    case 'occupied': return t('dolu');
    case 'notAllowed': return t('bu tarifeye dahil değil');
    default: return t('boş');
  }
}

/** "Koltuk 4A, pencere kenarı, ekonomi, ₺1.980, boş". */
export function seatA11yLabel(cell: SeatCell, priceText: string, state: SeatState, owner: number, passengers: number, t: TFn = trT): string {
  return `${t('Koltuk {seat}', { seat: cell.seat.seatNumber })}, ${t(POSITION_TEXT[cell.position])}, ${lower(t(seatTypeLabel(cell.seat.seatType)), t)}, ${priceText}, ${seatStateText(state, owner, passengers, t)}`;
}

/** Seat cell size that fits `columns` seats plus the aisle in `width`, clamped to [min, max]. */
export function seatCellSize(width: number, columns: number, aisle: number, gap: number, min: number, max: number): number {
  if (columns <= 0 || width <= 0) return min;
  const gaps = gap * Math.max(0, columns - 2);
  return Math.max(min, Math.min(max, Math.floor((width - aisle - gaps) / columns)));
}

/** Passenger tab text: "1. yolcu · 4A" or "1. yolcu · Otomatik". */
export function passengerSeatText(index: number, seat: string, t: TFn = trT): string {
  return t('{number}. yolcu · {seat}', { number: index + 1, seat: seat || t('Otomatik') });
}


// ── CabinLayout (SEAT-MAP-CONTRACT 6.4): one model for the internal seat list and the Duffel seat map (6.2) ──

/** 6.2 element. Seats carry designator, availability and price (TRY, null when unavailable). */
export interface OfferSeatElement {
  type: string;
  designator?: string | null;
  available?: boolean | null;
  price?: number | null;
  name?: string | null;
  disclosures?: string[] | null;
  /** PERSONA-FIXES-CONTRACT 7.4: passengers (offer order) the seat is sold to, each at its own TRY price; missing on old servers. */
  passengers?: SeatPassengerPrice[] | null;
}
export interface SeatPassengerPrice { passengerIndex: number; price: number }
export interface OfferSeatRow { number: number | null; exitRow: boolean; sections: OfferSeatElement[][] }
export interface OfferSeatCabin {
  cabinClass: string;
  deck: number;
  aisles: number;
  wingFirstRow: number | null;
  wingLastRow: number | null;
  rows: OfferSeatRow[];
}
export interface OfferSeatSegment {
  segmentIndex: number;
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  cabins: OfferSeatCabin[];
}
/** GET /api/flight-offers/{offerId}/seat-map. `segments: []` = the airline gives no seat map. */
export interface OfferSeatMap { offerId: string; currency: string; segments: OfferSeatSegment[] }

export type FacilityKind = 'LAVATORY' | 'GALLEY' | 'CLOSET' | 'STAIRS' | 'BASSINET';
export const FACILITY_LABEL: Record<FacilityKind, string> = {
  LAVATORY: 'Tuvalet', GALLEY: 'Mutfak', CLOSET: 'Dolap', STAIRS: 'Merdiven', BASSINET: 'Bebek beşiği',
};

export interface LayoutSeat {
  seatNumber: string;
  /** Cabin (ECONOMY, BUSINESS, ...). */
  seatType: string;
  /** null when unknown (unavailable Duffel seats). */
  price: number | null;
  available: boolean;
  position: SeatPosition;
  exitRow: boolean;
  name: string | null;
  disclosures: string[];
  /** DUFFEL (7.4): passengers the seat is sold to with their prices; null/missing = available and price hold for everybody. */
  soldTo?: SeatPassengerPrice[] | null;
}

export type LayoutCell =
  | { kind: 'seat'; seat: LayoutSeat }
  | { kind: 'facility'; facility: FacilityKind }
  | { kind: 'empty' };

export interface LayoutRow {
  /** Seat row number, null for a row without seats. */
  row: number | null;
  exitRow: boolean;
  wing: boolean;
  /** One list per section (sections are split by aisles). */
  sections: LayoutCell[][];
}

export interface LayoutCabin {
  seatType: string;
  deck: number;
  /** Column letters per section ('' where unknown). */
  letters: string[][];
  rows: LayoutRow[];
  /** Price range of the seats (Duffel: available seats only), null without prices. */
  minPrice: number | null;
  maxPrice: number | null;
}

export interface CabinLayout { cabins: LayoutCabin[]; decks: number[] }

/** Section 2 cabins as a layout: two sections per cabin, no exit rows, wings or facilities (none in the data). */
export function layoutFromSeats(seats: MapSeat[]): CabinLayout {
  const cabins: LayoutCabin[] = buildCabins(seats).map((c) => ({
    seatType: c.seatType,
    deck: 0,
    letters: [c.leftLetters, c.rightLetters],
    minPrice: c.minPrice,
    maxPrice: c.maxPrice,
    rows: c.rows.map((r) => ({
      row: r.row, exitRow: false, wing: false,
      sections: [r.left, r.right].map((side) => side.map((cell): LayoutCell => (cell
        ? { kind: 'seat', seat: { seatNumber: cell.seat.seatNumber, seatType: cell.seat.seatType, price: cell.seat.price, available: cell.seat.available, position: cell.position, exitRow: false, name: null, disclosures: [] } }
        : { kind: 'empty' }))),
    })),
  }));
  return { cabins, decks: cabins.length > 0 ? [0] : [] };
}

const FACILITIES: readonly string[] = ['LAVATORY', 'GALLEY', 'CLOSET', 'STAIRS', 'BASSINET'];

/** Window at the outer columns of the outer sections, aisle next to an aisle, middle otherwise. */
export function sectionPosition(section: number, index: number, sections: number, width: number): SeatPosition {
  if ((section === 0 && index === 0) || (section === sections - 1 && index === width - 1)) return 'window';
  if ((section > 0 && index === 0) || (section < sections - 1 && index === width - 1)) return 'aisle';
  return 'middle';
}

/**
 * One segment of the 6.2 seat map as a layout; Duffel's sections (aisles), exit rows, wings and facilities kept.
 * Columns are the seat letters a section uses in this cabin. A seat sits in the column of its letter, because Duffel
 * leaves a missing seat out ("28A 28C" keeps B as a gap); cells without a letter (facilities, empty) fill the free
 * columns in Duffel's order.
 */
export function layoutFromOffer(segment: Pick<OfferSeatSegment, 'cabins'>): CabinLayout {
  const cabins: LayoutCabin[] = segment.cabins.map((c) => {
    const sectionCount = Math.max(1, ...c.rows.map((r) => r.sections.length));
    const letterOf = (e: OfferSeatElement): string | null =>
      (e.type === 'SEAT' && e.designator ? parseSeatNumber(e.designator)?.letter ?? null : null);
    const letters = Array.from({ length: sectionCount }, (_, s) => {
      const found = new Set<string>();
      for (const r of c.rows) for (const e of r.sections[s] ?? []) { const l = letterOf(e); if (l) found.add(l); }
      return [...found].sort();
    });
    const prices: number[] = [];
    const wingOn = c.wingFirstRow != null && c.wingLastRow != null;
    const toCell = (e: OfferSeatElement, r: OfferSeatRow, s: number, k: number, width: number): LayoutCell => {
      if (e.type === 'SEAT' && e.designator) {
        const available = e.available === true;
        const price = available && typeof e.price === 'number' ? e.price : null;
        if (price != null) prices.push(price);
        return { kind: 'seat', seat: {
          seatNumber: e.designator, seatType: c.cabinClass, price, available,
          position: sectionPosition(s, k, r.sections.length, width), exitRow: r.exitRow,
          name: e.name ?? null, disclosures: e.disclosures ?? [],
          ...(Array.isArray(e.passengers) ? { soldTo: e.passengers } : {}),
        } };
      }
      if (FACILITIES.includes(e.type)) return { kind: 'facility', facility: e.type as FacilityKind };
      return { kind: 'empty' };
    };
    const rows: LayoutRow[] = c.rows.map((r) => ({
      row: r.number,
      exitRow: r.exitRow,
      wing: wingOn && r.number != null && r.number >= (c.wingFirstRow as number) && r.number <= (c.wingLastRow as number),
      sections: r.sections.map((sec, s) => {
        const cols = letters[s] ?? [];
        // rows without a lettered seat here (galley, lavatory, bassinet rows) keep Duffel's order; the view stretches them
        if (cols.length === 0 || !sec.some((e) => letterOf(e) != null)) return sec.map((e, k) => toCell(e, r, s, k, sec.length));
        const out: LayoutCell[] = cols.map((): LayoutCell => ({ kind: 'empty' }));
        const taken = cols.map(() => false);
        const rest: OfferSeatElement[] = [];
        for (const e of sec) {
          const l = letterOf(e);
          const at = l ? cols.indexOf(l) : -1;
          if (at >= 0 && !taken[at]) { out[at] = toCell(e, r, s, at, cols.length); taken[at] = true; } else rest.push(e);
        }
        let k = 0;
        for (const e of rest) {
          while (k < out.length && taken[k]) k++;
          if (k >= out.length) break;
          out[k] = toCell(e, r, s, k, cols.length);
          taken[k] = true;
        }
        return out;
      }),
    }));
    return {
      seatType: c.cabinClass, deck: c.deck, letters, rows,
      minPrice: prices.length > 0 ? Math.min(...prices) : null,
      maxPrice: prices.length > 0 ? Math.max(...prices) : null,
    };
  });
  return { cabins, decks: [...new Set(cabins.map((c) => c.deck))].sort((a, b) => a - b) };
}

/** Seats in the layout, in row order. */
export function layoutSeats(layout: CabinLayout): LayoutSeat[] {
  const out: LayoutSeat[] = [];
  for (const c of layout.cabins) for (const r of c.rows) for (const s of r.sections) for (const cell of s) if (cell.kind === 'seat') out.push(cell.seat);
  return out;
}

/** Horizontal scroll state of a cabin: does it overflow its frame, and is there more content before / after the view (1 px slack). */
export function scrollEdges(contentWidth: number, frameWidth: number, offset: number): { overflow: boolean; start: boolean; end: boolean } {
  const overflow = frameWidth > 0 && contentWidth - frameWidth > 1;
  if (!overflow) return { overflow: false, start: false, end: false };
  const max = contentWidth - frameWidth;
  const at = Math.min(max, Math.max(0, offset));
  return { overflow: true, start: at > 1, end: max - at > 1 };
}

/** Largest number of seat columns in a layout and its sections (for sizing). */
export function layoutColumns(layout: CabinLayout): { columns: number; sections: number } {
  let columns = 0;
  let sections = 0;
  for (const c of layout.cabins) {
    columns = Math.max(columns, c.letters.reduce((t, l) => t + l.length, 0));
    sections = Math.max(sections, c.letters.length);
  }
  return { columns, sections };
}

/** "₺450", "₺1.250" (whole lira, tr-TR grouping). */
export function shortTry(v: number): string {
  return `₺${String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

/** Duffel seat price text: "Ücretsiz" for 0, "₺450" otherwise. */
export const seatPriceText = (v: number, t: TFn = trT): string => (v === 0 ? t('Ücretsiz') : shortTry(v));

/** "Koltuk 14C, pencere kenarı, acil çıkış sırası, ekonomi, ₺450, boş" (price part left out when unknown). */
export function layoutSeatA11yLabel(seat: LayoutSeat, priceText: string | null, state: SeatState, owner: number, passengers: number, t: TFn = trT): string {
  return [
    t('Koltuk {seat}', { seat: seat.seatNumber }), t(POSITION_TEXT[seat.position]), seat.exitRow ? t('acil çıkış sırası') : null,
    lower(t(seatTypeLabel(seat.seatType)), t), priceText, seatStateText(state, owner, passengers, t),
  ].filter(Boolean).join(', ');
}

/** Chosen seat summary: "Koltuk 14C · ₺450" or "Koltuk 14C · Ücretsiz". */
export function chosenSeatText(designator: string, price: number, t: TFn = trT): string {
  return t('Koltuk {seat} · {price}', { seat: designator, price: seatPriceText(price, t) });
}

export const DECK_LABEL = (deck: number, t: TFn = trT): string => (deck > 0 ? t('Üst kat') : t('Alt kat'));

const AIRPORT_CITY: Record<string, string> = {
  IST: 'İstanbul', SAW: 'İstanbul', ESB: 'Ankara', ADB: 'İzmir', AYT: 'Antalya', DLM: 'Dalaman', BJV: 'Bodrum', TZX: 'Trabzon',
  ADA: 'Adana', GZT: 'Gaziantep', ASR: 'Kayseri', DIY: 'Diyarbakır', ERZ: 'Erzurum', VAN: 'Van', SZF: 'Samsun', KYA: 'Konya',
};

/** Segment tab: "İstanbul → Antalya · ZZ1234" (airport code when the city is unknown). */
export function segmentTabText(s: Pick<OfferSeatSegment, 'departureAirport' | 'arrivalAirport' | 'flightNumber'>, t: TFn = trT): string {
  const city = (code: string) => (AIRPORT_CITY[code] ? t(AIRPORT_CITY[code]) : code);
  return `${city(s.departureAirport)} → ${city(s.arrivalAirport)} · ${s.flightNumber}`;
}

/** A chosen Duffel seat per segment and passenger (D112), as kept in the cart for display; passengerIndex missing = 0. */
export interface ChosenOfferSeat { segmentIndex: number; designator: string; price: number; passengerIndex?: number }

const paxOf = (c: Pick<ChosenOfferSeat, 'passengerIndex'>): number => c.passengerIndex ?? 0;

/** Seat order: segment, then passenger. */
const bySegmentPassenger = (a: ChosenOfferSeat, b: ChosenOfferSeat): number => a.segmentIndex - b.segmentIndex || paxOf(a) - paxOf(b);

/** Order request field `seats` (6.3, D112 3): one per segment and passenger, segment then passenger order. */
export function seatsRequest(chosen: ChosenOfferSeat[]): { segmentIndex: number; designator: string; passengerIndex: number }[] {
  return [...chosen].sort(bySegmentPassenger).map((c) => ({ segmentIndex: c.segmentIndex, designator: c.designator, passengerIndex: paxOf(c) }));
}

/** Designator per passenger on one segment ('' = none), for the seat states of the map. */
export function segmentSeatsByPassenger(chosen: ChosenOfferSeat[], segmentIndex: number, passengers: number): string[] {
  return Array.from({ length: Math.max(1, passengers) }, (_, i) => chosen.find((c) => c.segmentIndex === segmentIndex && paxOf(c) === i)?.designator ?? '');
}

/** Chosen seats of one passenger, segment order. */
export const passengerSeats = (chosen: ChosenOfferSeat[], passengerIndex: number): ChosenOfferSeat[] =>
  chosen.filter((c) => paxOf(c) === passengerIndex).sort(bySegmentPassenger);

/** Passenger tab of the Duffel map: "1. yolcu · 14C", "2. yolcu · Seçilmedi". */
export function offerPassengerTabText(index: number, designator: string, t: TFn = trT): string {
  return t('{number}. yolcu · {seat}', { number: index + 1, seat: designator || t('Seçilmedi') });
}

/** Drops seats of passengers beyond `passengers` (the adult count changed). */
export const seatsForPassengers = (chosen: ChosenOfferSeat[], passengers: number): ChosenOfferSeat[] => chosen.filter((c) => paxOf(c) < passengers);

/** Sum of the chosen seat prices. */
export const seatsTotal = (chosen: ChosenOfferSeat[]): number => chosen.reduce((t, c) => t + c.price, 0);

/** "Koltuk seçimi ₺450"; null without seats. */
export function seatsLineText(chosen: ChosenOfferSeat[], fmt: (v: number) => string, t: TFn = trT): string | null {
  return chosen.length > 0 ? t('Koltuk seçimi {price}', { price: fmt(seatsTotal(chosen)) }) : null;
}

/**
 * Chosen seat of a passenger on a segment after a tap: picks a free available seat, a second tap on it clears it.
 * A seat another passenger holds on that segment is not taken over (no seat twice).
 */
export function toggleOfferSeat(chosen: ChosenOfferSeat[], segmentIndex: number, seat: Pick<LayoutSeat, 'seatNumber' | 'available' | 'price'>, passengerIndex = 0): ChosenOfferSeat[] {
  const same = (c: ChosenOfferSeat) => c.segmentIndex === segmentIndex && paxOf(c) === passengerIndex;
  const rest = chosen.filter((c) => !same(c));
  const mine = chosen.find(same);
  if (mine && mine.designator === seat.seatNumber) return rest;
  if (!seat.available || seat.price == null) return chosen;
  if (rest.some((c) => c.segmentIndex === segmentIndex && c.designator === seat.seatNumber)) return chosen;
  const next: ChosenOfferSeat = { segmentIndex, designator: seat.seatNumber, price: seat.price, ...(passengerIndex > 0 ? { passengerIndex } : {}) };
  return [...rest, next].sort(bySegmentPassenger);
}

/**
 * PERSONA-FIXES-CONTRACT 7.4: the seat as passenger `pax` sees it. A DUFFEL seat with `soldTo` is available only to the
 * passengers it is sold to, at that passenger's price; without `soldTo` (old server, INTERNAL) the seat is unchanged.
 */
export function seatForPassenger<S extends Pick<LayoutSeat, 'available' | 'price' | 'soldTo'>>(seat: S, pax: number): S {
  if (!seat.soldTo) return seat;
  const sold = seat.soldTo.find((x) => x.passengerIndex === pax);
  return { ...seat, available: !!sold, price: sold ? sold.price : null };
}

/**
 * PERSONA-FIXES (live 31.12): an INTERNAL seat of the chosen fare costs nothing extra, the fare price is already in the
 * ticket. Its spoken name and the cabin heading say "bilete dahil" instead of a price that looked like a surcharge; seats
 * of other classes say "bu tarifeye dahil değil" (seatStateText) without a price, occupied seats no price either.
 */
export const SEAT_INCLUDED_TEXT = trT('bilete dahil');
export function internalSeatPriceText(state: SeatState, t: TFn = trT): string | null {
  return state === 'free' || state === 'mine' || state === 'other' ? t(SEAT_INCLUDED_TEXT) : null;
}
/** Cabin heading of an INTERNAL map: "bilete dahil" when the fare may take a seat of this cabin, else nothing. */
export function internalCabinPriceText(cabin: Pick<LayoutCabin, 'rows'>, allowed: ReadonlySet<string>, t: TFn = trT): string | null {
  for (const r of cabin.rows) for (const sec of r.sections) for (const c of sec) {
    if (c.kind === 'seat' && allowed.has(c.seat.seatNumber)) return t(SEAT_INCLUDED_TEXT);
  }
  return null;
}

/** PERSONA-FIXES-CONTRACT 7.4: who may not sit in an exit row (also checked by the seat service, 422 SEAT_EXIT_ROW). */
export const EXIT_ROW_TEXT = 'Acil çıkış sırası 18 yaşından küçükler ve kucağında bebek olan yolcular için seçilemez.';
export const EXIT_ROW_MIN_AGE = 18;

/** Full years from a 'YYYY-MM-DD' birth date to a 'YYYY-MM-DD' day; null when either is missing or malformed. */
function fullYears(birth: string | null | undefined, day: string): number | null {
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth ?? ''), d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!b || !d) return null;
  let age = Number(d[1]) - Number(b[1]);
  if (Number(d[2]) < Number(b[2]) || (Number(d[2]) === Number(b[2]) && Number(d[3]) < Number(b[3]))) age -= 1;
  return age;
}

/**
 * Per passenger (order: adults, children, infants): true when an exit row seat is not for them. Children and infants
 * never; an adult whose birth date makes them younger than 18 on the travel day, or who carries a lap infant
 * (`infantOf` = adult index per infant), neither. An adult without a birth date yet counts as 18 or older.
 */
export function exitRowBarred(types: string[], infantOf: number[], births: (string | null | undefined)[], day: string): boolean[] {
  const carriers = new Set(infantOf);
  return types.map((t, i) => {
    if (t !== 'ADULT') return true;
    if (carriers.has(i)) return true;
    const age = fullYears(births[i], day);
    return age != null && age < EXIT_ROW_MIN_AGE;
  });
}

/** Exit row seats of a Duffel seat map as "segmentIndex:designator" keys. */
export function exitSeatKeys(map: Pick<OfferSeatMap, 'segments'> | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const seg of map?.segments ?? []) {
    for (const s of layoutSeats(layoutFromOffer(seg))) if (s.exitRow) out.add(`${seg.segmentIndex}:${s.seatNumber}`);
  }
  return out;
}

/** Chosen seats without the exit row seats of barred passengers (after the party or a birth date changed). */
export function dropBarredExitSeats(chosen: ChosenOfferSeat[], exitSeats: ReadonlySet<string>, barred: boolean[]): ChosenOfferSeat[] {
  return chosen.filter((c) => !(barred[c.passengerIndex ?? 0] && exitSeats.has(`${c.segmentIndex}:${c.designator}`)));
}

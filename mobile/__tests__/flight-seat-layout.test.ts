import {
  chosenSeatText, DECK_LABEL, scrollEdges, FACILITY_LABEL, layoutColumns, layoutFromOffer, layoutFromSeats, layoutSeatA11yLabel, layoutSeats, seatPriceText,
  seatsLineText, seatsRequest, seatState, seatsTotal, seatTypeLabel, segmentTabText, shortTry, toggleOfferSeat, type LayoutCell, type LayoutSeat,
  offerPassengerTabText, passengerSeats, seatsForPassengers, segmentSeatsByPassenger,
  type MapSeat, type OfferSeatMap,
} from '@/features/flights/seatMap';

const seat = (seatNumber: string, over: Partial<MapSeat> = {}): MapSeat => ({ seatNumber, seatType: 'ECONOMY', price: 1980, available: true, ...over });
const eq = (a: unknown, b: unknown) => expect(a).toEqual(b);
const seatOf = (c: LayoutCell): LayoutSeat => (c as { kind: 'seat'; seat: LayoutSeat }).seat;

/** 6.2-shaped fixture: two segments, exit row, wings, facilities, paid, free and unavailable seats, two decks. */
const MAP: OfferSeatMap = {
  offerId: 'off_enc_1', currency: 'TRY', segments: [
    { segmentIndex: 0, flightNumber: 'ZZ1234', departureAirport: 'IST', arrivalAirport: 'AYT', cabins: [
      { cabinClass: 'ECONOMY', deck: 0, aisles: 1, wingFirstRow: 13, wingLastRow: 14, rows: [
        { number: null, exitRow: false, sections: [[{ type: 'LAVATORY' }, { type: 'EMPTY' }], [{ type: 'GALLEY' }]] },
        { number: 12, exitRow: false, sections: [
          [{ type: 'SEAT', designator: '12A', available: true, price: 0, name: null, disclosures: [] }, { type: 'SEAT', designator: '12B', available: false, price: null, name: null, disclosures: [] }, { type: 'SEAT', designator: '12C', available: true, price: 450, name: null, disclosures: [] }],
          [{ type: 'SEAT', designator: '12D', available: true, price: 450, name: null, disclosures: [] }, { type: 'EMPTY' }, { type: 'SEAT', designator: '12F', available: true, price: 0, name: null, disclosures: [] }]] },
        { number: 13, exitRow: true, sections: [
          [{ type: 'SEAT', designator: '13A', available: true, price: 1250.4, name: 'Extra legroom', disclosures: ['Must be able to assist in an emergency'] }, { type: 'SEAT', designator: '13B', available: true, price: 1250.4, name: null, disclosures: [] }, { type: 'SEAT', designator: '13C', available: false, price: null, name: null, disclosures: [] }],
          [{ type: 'SEAT', designator: '13D', available: true, price: 1250.4, name: null, disclosures: [] }, { type: 'SEAT', designator: '13E', available: true, price: 1250.4, name: null, disclosures: [] }, { type: 'SEAT', designator: '13F', available: true, price: 1250.4, name: null, disclosures: [] }]] },
        { number: 14, exitRow: false, sections: [
          [{ type: 'BASSINET' }, { type: 'SEAT', designator: '14B', available: true, price: 0, name: null, disclosures: [] }, { type: 'SEAT', designator: '14C', available: true, price: 450, name: null, disclosures: [] }],
          [{ type: 'SEAT', designator: '14D', available: true, price: 450, name: null, disclosures: [] }, { type: 'SEAT', designator: '14E', available: true, price: 0, name: null, disclosures: [] }, { type: 'SEAT', designator: '14F', available: false, price: null, name: null, disclosures: [] }]] },
        { number: null, exitRow: false, sections: [[{ type: 'CLOSET' }], [{ type: 'STAIRS' }, { type: 'UNKNOWN_THING' }]] },
      ] },
    ] },
    { segmentIndex: 1, flightNumber: 'ZZ5678', departureAirport: 'AYT', arrivalAirport: 'XYZ', cabins: [
      { cabinClass: 'BUSINESS', deck: 1, aisles: 2, wingFirstRow: null, wingLastRow: null, rows: [
        { number: 2, exitRow: false, sections: [
          [{ type: 'SEAT', designator: '2A', available: true, price: 900, name: null, disclosures: [] }],
          [{ type: 'SEAT', designator: '2D', available: true, price: 900, name: null, disclosures: [] }, { type: 'SEAT', designator: '2E', available: false, price: null, name: null, disclosures: [] }],
          [{ type: 'SEAT', designator: '2K', available: true, price: 900, name: null, disclosures: [] }]] },
      ] },
      { cabinClass: 'ECONOMY', deck: 0, aisles: 1, wingFirstRow: null, wingLastRow: null, rows: [
        { number: 30, exitRow: false, sections: [[{ type: 'SEAT', designator: '30A', available: true, price: 0, name: null, disclosures: [] }], [{ type: 'SEAT', designator: '30C', available: true, price: 0, name: null, disclosures: [] }]] },
      ] },
    ] },
  ],
};

describe('seat map CabinLayout (SEAT-MAP-CONTRACT 6.4)', () => {
  it('puts a seat in the column of its letter when Duffel leaves a seat out (3-3-3, live 14.12)', () => {
    const s = (designator: string) => ({ type: 'SEAT', designator, available: true, price: 1022, name: null, disclosures: [] });
    const l = layoutFromOffer({ cabins: [{ cabinClass: 'ECONOMY', deck: 0, aisles: 2, wingFirstRow: null, wingLastRow: null, rows: [
      { number: null, exitRow: false, sections: [[{ type: 'EMPTY' }, { type: 'BASSINET' }], [{ type: 'BASSINET' }]] },
      { number: 28, exitRow: false, sections: [[s('28A'), s('28C')], [s('28D'), s('28E'), s('28F')], [s('28J'), s('28K')]] },
      { number: 29, exitRow: false, sections: [[s('29A'), s('29B'), s('29C')], [s('29D'), s('29E'), s('29F')], [s('29H'), s('29J'), s('29K')]] },
    ] }] });
    const c = l.cabins[0];
    eq(c.letters, [['A', 'B', 'C'], ['D', 'E', 'F'], ['H', 'J', 'K']]);
    const row28 = c.rows[1].sections;
    eq(row28[0].map((x) => (x.kind === 'seat' ? x.seat.seatNumber : x.kind)), ['28A', 'empty', '28C']);
    eq(row28[2].map((x) => (x.kind === 'seat' ? x.seat.seatNumber : x.kind)), ['empty', '28J', '28K']);
    eq(seatOf(row28[0][2]).position, 'aisle');
    eq(seatOf(row28[2][2]).position, 'window');
    eq(c.rows[0].sections, [[{ kind: 'empty' }, { kind: 'facility', facility: 'BASSINET' }], [{ kind: 'facility', facility: 'BASSINET' }]]);
  });

  it('builds the 6.2 layout with Duffel sections, facilities, exit rows and wings', () => {
    const l = layoutFromOffer(MAP.segments[0]);
    eq(l.decks, [0]);
    eq(l.cabins.length, 1);
    const c = l.cabins[0];
    eq(c.letters, [['A', 'B', 'C'], ['D', 'E', 'F']]);
    eq(c.rows.map((r) => r.row), [null, 12, 13, 14, null]);
    eq(c.rows.map((r) => r.exitRow), [false, false, true, false, false]);
    eq(c.rows.map((r) => r.wing), [false, false, true, true, false]);
    eq(c.rows[0].sections, [[{ kind: 'facility', facility: 'LAVATORY' }, { kind: 'empty' }], [{ kind: 'facility', facility: 'GALLEY' }]]);
    eq(c.rows[4].sections, [[{ kind: 'facility', facility: 'CLOSET' }], [{ kind: 'facility', facility: 'STAIRS' }, { kind: 'empty' }]]);
    eq(c.rows[3].sections[0][0], { kind: 'facility', facility: 'BASSINET' });
    eq(c.rows[1].sections[1][1], { kind: 'empty' });
    eq(c.minPrice, 0);
    eq(c.maxPrice, 1250.4);
  });

  it('keeps paid, free and unavailable seats with position and exit row', () => {
    const seats = layoutSeats(layoutFromOffer(MAP.segments[0]));
    const by = (d: string) => seats.find((s) => s.seatNumber === d) as LayoutSeat;
    eq(by('12A'), { seatNumber: '12A', seatType: 'ECONOMY', price: 0, available: true, position: 'window', exitRow: false, name: null, disclosures: [] });
    eq(by('12B').available, false);
    eq(by('12B').price, null);
    eq(by('12C').position, 'aisle');
    eq(by('12D').position, 'aisle');
    eq(by('13B').position, 'middle');
    eq(by('13A').exitRow, true);
    eq(by('13A').disclosures, ['Must be able to assist in an emergency']);
    eq(by('13A').name, 'Extra legroom');
    eq(seats.length, 16);
  });

  it('second segment: decks, three sections and no wings', () => {
    const l = layoutFromOffer(MAP.segments[1]);
    eq(l.decks, [0, 1]);
    eq(l.cabins.map((c) => [c.seatType, c.deck]), [['BUSINESS', 1], ['ECONOMY', 0]]);
    eq(l.cabins[0].letters, [['A'], ['D', 'E'], ['K']]);
    eq(l.cabins[0].rows[0].wing, false);
    eq(layoutSeats(l).map((s) => [s.seatNumber, s.position]), [['2A', 'window'], ['2D', 'aisle'], ['2E', 'aisle'], ['2K', 'window'], ['30A', 'window'], ['30C', 'window']]);
    eq(layoutColumns(l), { columns: 4, sections: 3 });
  });

  it('builds the internal layout with the section 2 look', () => {
    const l = layoutFromSeats([seat('3A'), seat('3B'), seat('3C', { available: false }), seat('3D'), seat('4A'), seat('4D'), seat('1A', { seatType: 'BUSINESS', price: 4950 }), seat('1C', { seatType: 'BUSINESS', price: 4950 })]);
    eq(l.decks, [0]);
    eq(l.cabins.map((c) => c.seatType), ['BUSINESS', 'ECONOMY']);
    eq(l.cabins[1].letters, [['A', 'B'], ['C', 'D']]);
    eq(l.cabins[1].rows.map((r) => [r.row, r.exitRow, r.wing]), [[3, false, false], [4, false, false]]);
    eq(l.cabins[1].rows[1].sections[0][1], { kind: 'empty' });
    eq(seatOf(l.cabins[1].rows[0].sections[1][0]).available, false);
    eq(seatOf(l.cabins[1].rows[0].sections[0][0]).position, 'window');
    eq([l.cabins[0].minPrice, l.cabins[0].maxPrice], [4950, 4950]);
    eq(layoutFromSeats([]), { cabins: [], decks: [] });
  });

  it('labels, prices and texts', () => {
    const seats = layoutSeats(layoutFromOffer(MAP.segments[0]));
    const by = (d: string) => seats.find((s) => s.seatNumber === d) as LayoutSeat;
    eq(layoutSeatA11yLabel(by('13A'), seatPriceText(450), 'free', -1, 1), 'Koltuk 13A, pencere kenarı, acil çıkış sırası, ekonomi, ₺450, boş');
    eq(layoutSeatA11yLabel(by('12B'), null, 'occupied', -1, 1), 'Koltuk 12B, orta, ekonomi, dolu');
    eq(shortTry(1250.4), '₺1.250');
    eq(shortTry(450), '₺450');
    eq(seatPriceText(0), 'Ücretsiz');
    eq(chosenSeatText('14C', 450), 'Koltuk 14C · ₺450');
    eq(chosenSeatText('14C', 0), 'Koltuk 14C · Ücretsiz');
    eq(segmentTabText(MAP.segments[0]), 'İstanbul → Antalya · ZZ1234');
    eq(segmentTabText(MAP.segments[1]), 'Antalya → XYZ · ZZ5678');
    eq([DECK_LABEL(0), DECK_LABEL(1)], ['Alt kat', 'Üst kat']);
    eq(FACILITY_LABEL.BASSINET, 'Bebek beşiği');
    eq(seatTypeLabel('PREMIUM_ECONOMY'), 'Premium Ekonomi');
  });

  it('chooses, replaces and clears one seat per segment', () => {
    const seats = layoutSeats(layoutFromOffer(MAP.segments[0]));
    const by = (d: string) => seats.find((s) => s.seatNumber === d) as LayoutSeat;
    let chosen = toggleOfferSeat([], 0, by('14C'));
    chosen = toggleOfferSeat(chosen, 1, { seatNumber: '2A', available: true, price: 900 });
    eq(chosen, [{ segmentIndex: 0, designator: '14C', price: 450 }, { segmentIndex: 1, designator: '2A', price: 900 }]);
    chosen = toggleOfferSeat(chosen, 0, by('12A'));
    eq(chosen, [{ segmentIndex: 0, designator: '12A', price: 0 }, { segmentIndex: 1, designator: '2A', price: 900 }]);
    eq(toggleOfferSeat(chosen, 0, by('12B')), chosen);
    eq(seatsRequest(chosen), [{ segmentIndex: 0, designator: '12A', passengerIndex: 0 }, { segmentIndex: 1, designator: '2A', passengerIndex: 0 }]);
    eq(seatsTotal(chosen), 900);
    eq(seatsLineText(chosen, shortTry), 'Koltuk seçimi ₺900');
    eq(seatsLineText([], shortTry), null);
    chosen = toggleOfferSeat(chosen, 0, by('12A'));
    eq(chosen, [{ segmentIndex: 1, designator: '2A', price: 900 }]);
    eq(seatState(by('12B'), 0, [''], new Set(seats.filter((s) => s.available).map((s) => s.seatNumber))), 'occupied');
  });

  it('keeps one seat per passenger and segment and never the same seat twice (D112)', () => {
    const free = (d: string, price = 450) => ({ seatNumber: d, available: true, price });
    let chosen = toggleOfferSeat([], 0, free('14C'), 0);
    chosen = toggleOfferSeat(chosen, 0, free('14D'), 1);
    eq(chosen, [{ segmentIndex: 0, designator: '14C', price: 450 }, { segmentIndex: 0, designator: '14D', price: 450, passengerIndex: 1 }]);
    eq(toggleOfferSeat(chosen, 0, free('14C'), 1), chosen);
    chosen = toggleOfferSeat(chosen, 1, free('2A', 0), 1);
    eq(segmentSeatsByPassenger(chosen, 0, 2), ['14C', '14D']);
    eq(segmentSeatsByPassenger(chosen, 1, 2), ['', '2A']);
    eq(passengerSeats(chosen, 1).map((c) => c.designator), ['14D', '2A']);
    eq(seatsRequest(chosen), [
      { segmentIndex: 0, designator: '14C', passengerIndex: 0 }, { segmentIndex: 0, designator: '14D', passengerIndex: 1 },
      { segmentIndex: 1, designator: '2A', passengerIndex: 1 },
    ]);
    eq(seatsTotal(chosen), 900);
    chosen = toggleOfferSeat(chosen, 0, free('14D'), 1);
    eq(segmentSeatsByPassenger(chosen, 0, 2), ['14C', '']);
    eq(seatsForPassengers(chosen, 1), [{ segmentIndex: 0, designator: '14C', price: 450 }]);
    eq(offerPassengerTabText(0, '14C'), '1. yolcu · 14C');
    eq(offerPassengerTabText(1, ''), '2. yolcu · Seçilmedi');
  });
});

describe('scrollEdges', () => {
  it('reports overflow and the side with more content', () => {
    eq(scrollEdges(300, 360, 0), { overflow: false, start: false, end: false });
    eq(scrollEdges(360.5, 360, 0), { overflow: false, start: false, end: false });
    eq(scrollEdges(0, 0, 0), { overflow: false, start: false, end: false });
    eq(scrollEdges(500, 360, 0), { overflow: true, start: false, end: true });
    eq(scrollEdges(500, 360, 70), { overflow: true, start: true, end: true });
    eq(scrollEdges(500, 360, 140), { overflow: true, start: true, end: false });
    eq(scrollEdges(500, 360, 200), { overflow: true, start: true, end: false });
    eq(scrollEdges(500, 360, -20), { overflow: true, start: false, end: true });
  });
});

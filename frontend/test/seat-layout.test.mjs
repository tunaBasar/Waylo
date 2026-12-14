import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/seat-map.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const h = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const seat = (seatNumber, over = {}) => ({ seatNumber, seatType: 'ECONOMY', price: 1980, available: true, ...over });
const eq = (a, b) => assert.deepEqual(a, b);

/** 6.2-shaped fixture: two segments, exit row, wings, facilities, paid, free and unavailable seats, two decks. */
const MAP = {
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

test('puts a seat in the column of its letter when Duffel leaves a seat out (3-3-3, live 14.12)', () => {
  const s = (designator) => ({ type: 'SEAT', designator, available: true, price: 1022, name: null, disclosures: [] });
  const l = h.layoutFromOffer({ cabins: [{ cabinClass: 'ECONOMY', deck: 0, aisles: 2, wingFirstRow: null, wingLastRow: null, rows: [
    { number: null, exitRow: false, sections: [[{ type: 'EMPTY' }, { type: 'BASSINET' }], [{ type: 'BASSINET' }]] },
    { number: 28, exitRow: false, sections: [[s('28A'), s('28C')], [s('28D'), s('28E'), s('28F')], [s('28J'), s('28K')]] },
    { number: 29, exitRow: false, sections: [[s('29A'), s('29B'), s('29C')], [s('29D'), s('29E'), s('29F')], [s('29H'), s('29J'), s('29K')]] },
  ] }] });
  const c = l.cabins[0];
  eq(c.letters, [['A', 'B', 'C'], ['D', 'E', 'F'], ['H', 'J', 'K']]);
  const row28 = c.rows[1].sections;
  eq(row28[0].map((x) => (x.kind === 'seat' ? x.seat.seatNumber : x.kind)), ['28A', 'empty', '28C']);
  eq(row28[2].map((x) => (x.kind === 'seat' ? x.seat.seatNumber : x.kind)), ['empty', '28J', '28K']);
  eq(row28[0][2].seat.position, 'aisle');
  eq(row28[2][2].seat.position, 'window');
  eq(c.rows[0].sections, [[{ kind: 'empty' }, { kind: 'facility', facility: 'BASSINET' }], [{ kind: 'facility', facility: 'BASSINET' }]]);
});

test('builds the 6.2 layout with Duffel sections, facilities, exit rows and wings', () => {
  const l = h.layoutFromOffer(MAP.segments[0]);
  eq(l.decks, [0]);
  eq(l.cabins.length, 1);
  const c = l.cabins[0];
  eq(c.letters, [['A', 'B', 'C'], ['D', 'E', 'F']]);
  eq(c.rows.map(r => r.row), [null, 12, 13, 14, null]);
  eq(c.rows.map(r => r.exitRow), [false, false, true, false, false]);
  eq(c.rows.map(r => r.wing), [false, false, true, true, false]);
  eq(c.rows[0].sections, [[{ kind: 'facility', facility: 'LAVATORY' }, { kind: 'empty' }], [{ kind: 'facility', facility: 'GALLEY' }]]);
  eq(c.rows[4].sections, [[{ kind: 'facility', facility: 'CLOSET' }], [{ kind: 'facility', facility: 'STAIRS' }, { kind: 'empty' }]]);
  eq(c.rows[3].sections[0][0], { kind: 'facility', facility: 'BASSINET' });
  eq(c.rows[1].sections[1][1], { kind: 'empty' });
  eq(c.minPrice, 0);
  eq(c.maxPrice, 1250.4);
});

test('keeps paid, free and unavailable seats with position and exit row', () => {
  const seats = h.layoutSeats(h.layoutFromOffer(MAP.segments[0]));
  const by = d => seats.find(s => s.seatNumber === d);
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

test('second segment: decks, three sections and no wings', () => {
  const l = h.layoutFromOffer(MAP.segments[1]);
  eq(l.decks, [0, 1]);
  eq(l.cabins.map(c => [c.seatType, c.deck]), [['BUSINESS', 1], ['ECONOMY', 0]]);
  eq(l.cabins[0].letters, [['A'], ['D', 'E'], ['K']]);
  eq(l.cabins[0].rows[0].wing, false);
  eq(h.layoutSeats(l).map(s => [s.seatNumber, s.position]), [['2A', 'window'], ['2D', 'aisle'], ['2E', 'aisle'], ['2K', 'window'], ['30A', 'window'], ['30C', 'window']]);
  eq(h.layoutColumns(l), { columns: 4, sections: 3 });
});

test('builds the internal layout with the section 2 look', () => {
  const l = h.layoutFromSeats([seat('3A'), seat('3B'), seat('3C', { available: false }), seat('3D'), seat('4A'), seat('4D'), seat('1A', { seatType: 'BUSINESS', price: 4950 }), seat('1C', { seatType: 'BUSINESS', price: 4950 })]);
  eq(l.decks, [0]);
  eq(l.cabins.map(c => c.seatType), ['BUSINESS', 'ECONOMY']);
  eq(l.cabins[1].letters, [['A', 'B'], ['C', 'D']]);
  eq(l.cabins[1].rows.map(r => [r.row, r.exitRow, r.wing]), [[3, false, false], [4, false, false]]);
  eq(l.cabins[1].rows[1].sections[0][1], { kind: 'empty' });
  eq(l.cabins[1].rows[0].sections[1][0].seat.available, false);
  eq(l.cabins[1].rows[0].sections[0][0].seat.position, 'window');
  eq([l.cabins[0].minPrice, l.cabins[0].maxPrice], [4950, 4950]);
  eq(h.layoutFromSeats([]), { cabins: [], decks: [] });
});

test('labels, prices and texts', () => {
  const seats = h.layoutSeats(h.layoutFromOffer(MAP.segments[0]));
  const by = d => seats.find(s => s.seatNumber === d);
  eq(h.layoutSeatA11yLabel(by('13A'), h.seatPriceText(450), 'free', -1, 1), 'Koltuk 13A, pencere kenarı, acil çıkış sırası, ekonomi, ₺450, boş');
  eq(h.layoutSeatA11yLabel(by('12B'), null, 'occupied', -1, 1), 'Koltuk 12B, orta, ekonomi, dolu');
  eq(h.shortTry(1250.4), '₺1.250');
  eq(h.shortTry(450), '₺450');
  eq(h.seatPriceText(0), 'Ücretsiz');
  eq(h.chosenSeatText('14C', 450), 'Koltuk 14C · ₺450');
  eq(h.chosenSeatText('14C', 0), 'Koltuk 14C · Ücretsiz');
  eq(h.segmentTabText(MAP.segments[0]), 'İstanbul → Antalya · ZZ1234');
  eq(h.segmentTabText(MAP.segments[1]), 'Antalya → XYZ · ZZ5678');
  eq([h.DECK_LABEL(0), h.DECK_LABEL(1)], ['Alt kat', 'Üst kat']);
  eq(h.FACILITY_LABEL.BASSINET, 'Bebek beşiği');
  eq(h.seatTypeLabel('PREMIUM_ECONOMY'), 'Premium Ekonomi');
});

test('chooses, replaces and clears one seat per segment', () => {
  const seats = h.layoutSeats(h.layoutFromOffer(MAP.segments[0]));
  const by = d => seats.find(s => s.seatNumber === d);
  let chosen = h.toggleOfferSeat([], 0, by('14C'));
  chosen = h.toggleOfferSeat(chosen, 1, { seatNumber: '2A', available: true, price: 900 });
  eq(chosen, [{ segmentIndex: 0, designator: '14C', price: 450 }, { segmentIndex: 1, designator: '2A', price: 900 }]);
  chosen = h.toggleOfferSeat(chosen, 0, by('12A'));
  eq(chosen, [{ segmentIndex: 0, designator: '12A', price: 0 }, { segmentIndex: 1, designator: '2A', price: 900 }]);
  eq(h.toggleOfferSeat(chosen, 0, by('12B')), chosen);
  eq(h.seatsRequest(chosen), [{ segmentIndex: 0, designator: '12A', passengerIndex: 0 }, { segmentIndex: 1, designator: '2A', passengerIndex: 0 }]);
  eq(h.seatsTotal(chosen), 900);
  eq(h.seatsLineText(chosen, h.shortTry), 'Koltuk seçimi ₺900');
  eq(h.seatsLineText([], h.shortTry), null);
  chosen = h.toggleOfferSeat(chosen, 0, by('12A'));
  eq(chosen, [{ segmentIndex: 1, designator: '2A', price: 900 }]);
  eq(h.seatState(by('12B'), 0, [''], new Set(seats.filter(s => s.available).map(s => s.seatNumber))), 'occupied');
});

test('keeps one seat per passenger and segment and never the same seat twice (D112)', () => {
  const free = (d, price = 450) => ({ seatNumber: d, available: true, price });
  let chosen = h.toggleOfferSeat([], 0, free('14C'), 0);
  chosen = h.toggleOfferSeat(chosen, 0, free('14D'), 1);
  eq(chosen, [{ segmentIndex: 0, designator: '14C', price: 450 }, { segmentIndex: 0, designator: '14D', price: 450, passengerIndex: 1 }]);
  eq(h.toggleOfferSeat(chosen, 0, free('14C'), 1), chosen);
  chosen = h.toggleOfferSeat(chosen, 1, free('2A', 0), 1);
  eq(h.segmentSeatsByPassenger(chosen, 0, 2), ['14C', '14D']);
  eq(h.segmentSeatsByPassenger(chosen, 1, 2), ['', '2A']);
  eq(h.passengerSeats(chosen, 1).map(c => c.designator), ['14D', '2A']);
  eq(h.seatsRequest(chosen), [
    { segmentIndex: 0, designator: '14C', passengerIndex: 0 }, { segmentIndex: 0, designator: '14D', passengerIndex: 1 },
    { segmentIndex: 1, designator: '2A', passengerIndex: 1 },
  ]);
  eq(h.seatsTotal(chosen), 900);
  chosen = h.toggleOfferSeat(chosen, 0, free('14D'), 1);
  eq(h.segmentSeatsByPassenger(chosen, 0, 2), ['14C', '']);
  eq(h.seatsForPassengers(chosen, 1), [{ segmentIndex: 0, designator: '14C', price: 450 }]);
  eq(h.offerPassengerTabText(0, '14C'), '1. yolcu · 14C');
  eq(h.offerPassengerTabText(1, ''), '2. yolcu · Seçilmedi');
});

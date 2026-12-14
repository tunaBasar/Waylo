import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const load = async (file) => {
  const source = await readFile(new URL(file, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
};
const h = await load('../src/lib/flight-extras.ts');
const d = await load('../src/lib/flight-duffel.ts');
const eq = (a, b) => assert.deepEqual(a, b);
const tl = v => `₺${v}`;

const BAG = { id: 'ase_1', passengerIndex: 0, segmentIndexes: [0, 1], kind: 'CHECKED', maxWeightKg: 23, maxQuantity: 2, price: 1250 };
const BAG2 = { id: 'ase_2', passengerIndex: 1, segmentIndexes: [0], kind: 'CARRY_ON', maxWeightKg: 8, maxQuantity: 1, price: 400.5 };

test('cabin choice: Ekonomi and Business, any input read safely', () => {
  eq(h.SEARCH_CABINS.map(c => c.label), ['Ekonomi', 'Business']);
  eq(h.searchCabin('BUSINESS'), 'BUSINESS');
  eq(h.searchCabin(['BUSINESS']), 'BUSINESS');
  eq(h.searchCabin('FIRST'), 'ECONOMY');
  eq(h.searchCabin(null), 'ECONOMY');
  eq(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'].map(h.cabinText), ['Ekonomi', 'Premium Ekonomi', 'Business', 'First']);
});

test('bag option text', () => {
  eq(h.bagOptionText(BAG), '23 kg valiz · ₺1.250');
  eq(h.bagOptionText(BAG2), '8 kg kabin bagajı · ₺401');
  eq(h.bagOptionText({ kind: 'CHECKED', maxWeightKg: null, price: 1250 }), 'Valiz · ₺1.250');
});

test('bag stepper 0..maxQuantity, totals and request', () => {
  let chosen = h.setBagQuantity([], BAG, 1);
  chosen = h.setBagQuantity(chosen, BAG, 5);
  eq(h.bagQuantity(chosen, 'ase_1'), 2);
  chosen = h.setBagQuantity(chosen, BAG2, 1);
  eq(h.bagsTotal(chosen), 2900.5);
  eq(h.bagsRequest(chosen), [{ id: 'ase_1', quantity: 2 }, { id: 'ase_2', quantity: 1 }]);
  eq(h.bagsLineText(chosen, tl), 'Ek bagaj ₺2900.5');
  chosen = h.setBagQuantity(chosen, BAG, -1);
  eq(chosen, [{ id: 'ase_2', passengerIndex: 1, quantity: 1, price: 400.5 }]);
  eq(h.setBagQuantity([], BAG, 0), []);
  eq(h.bagsLineText([], tl), null);
  eq(h.bagsOfPassenger([BAG, BAG2], 1), [BAG2]);
  eq(h.keepOfferedBags(h.setBagQuantity(h.setBagQuantity([], BAG, 2), BAG2, 1), [{ ...BAG, maxQuantity: 1 }]),
    [{ id: 'ase_1', passengerIndex: 0, quantity: 1, price: 1250 }]);
});

test('BAG_UNAVAILABLE text is the contract text', () => {
  eq(d.BAG_UNAVAILABLE_TEXT, 'Seçtiğiniz bagaj artık sunulmuyor. Lütfen yeniden seçin.');
  eq(d.DUFFEL_ERROR_MESSAGES.BAG_UNAVAILABLE, d.BAG_UNAVAILABLE_TEXT);
});

test('Duffel passenger list: one per adult, lead contact once', () => {
  const list = h.travellersFor(2, [{ ...h.emptyTraveller(), firstName: ' Ayşe ', lastName: 'Yılmaz', gender: 'FEMALE', birthDate: '1990-05-21' }]);
  list[1] = { ...list[1], firstName: 'Mehmet', lastName: 'Yılmaz', gender: 'MALE', birthDate: '1988-01-02', passportNumber: ' U123 ', passportCountry: 'tr', passportExpiry: '2031-01-01' };
  eq(h.duffelPassengersPayload(list, { email: ' a@b.co ', phone: '+905321112233' }, false), [
    { firstName: 'Ayşe', lastName: 'Yılmaz', title: 'MS', gender: 'FEMALE', birthDate: '1990-05-21', email: 'a@b.co', phone: '+905321112233' },
    { firstName: 'Mehmet', lastName: 'Yılmaz', title: 'MR', gender: 'MALE', birthDate: '1988-01-02' },
  ]);
  eq(h.duffelPassengersPayload(list, { email: 'a@b.co', phone: '+905321112233' }, true)[1],
    { firstName: 'Mehmet', lastName: 'Yılmaz', title: 'MR', gender: 'MALE', birthDate: '1988-01-02', passportNumber: 'U123', passportCountry: 'TR', passportExpiry: '2031-01-01' });
  eq(h.passengerTitle(1), '2. yolcu');
});

test('cart lines', () => {
  eq(h.passengerNamesText({ flightPassengers: [{ firstName: 'Ayşe', lastName: 'Yılmaz' }, { firstName: 'Mehmet', lastName: 'Yılmaz' }] }), 'Yolcular: Ayşe Yılmaz, Mehmet Yılmaz');
  eq(h.passengerNamesText({ flightPassengers: [{ firstName: 'Ayşe', lastName: 'Yılmaz' }] }), null);
  eq(h.seatNumbersText([{ designator: '14C' }, { designator: '14D' }]), 'Koltuklar: 14C, 14D');
  eq(h.seatNumbersText([]), null);
});

test('order detail passengers and new error codes', () => {
  eq(h.orderPassengerLines([{ index: 1, firstName: 'Mehmet', lastName: 'Yılmaz', seats: [], bags: [{ kind: 'CARRY_ON', maxWeightKg: 8, quantity: 1 }] },
    { index: 0, firstName: 'Ayşe', lastName: 'Yılmaz', seats: ['2A'], bags: [{ kind: 'CHECKED', maxWeightKg: 23, quantity: 1 }] }]),
  ['1. yolcu: Ayşe Yılmaz · Koltuk 2A · 1 x 23 kg valiz', '2. yolcu: Mehmet Yılmaz · 1 x 8 kg kabin bagajı']);
  eq(h.orderPassengerLines(null), []);
  eq(d.DUFFEL_ERROR_MESSAGES.PASSENGER_COUNT_MISMATCH, 'Bu teklif farklı bir yolcu sayısı için. Lütfen yeniden arama yapın.');
  eq(d.DUFFEL_ERROR_MESSAGES.INVALID_CABIN, 'Geçersiz kabin seçimi. Lütfen yeniden arama yapın.');
});

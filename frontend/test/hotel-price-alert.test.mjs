import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/hotel-price-alert.ts', import.meta.url), 'utf8');
const m = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);

const stay = { city: 'Antalya', checkIn: '2027-02-12', checkOut: '2027-02-15', adults: 2, rooms: 1, childrenAges: [5, 9] };

test('D130: a city or one hotel, the party, a wished total only when above zero', () => {
  assert.deepEqual(m.hotelAlertRequest(stay), { vertical: 'HOTEL', origin: 'Antalya', destination: '*', travelDate: '2027-02-12', adults: 2, checkOut: '2027-02-15', rooms: 1, childrenAges: [5, 9] });
  const one = m.hotelAlertRequest({ ...stay, hotelId: 'h1', hotelName: 'Kaleiçi Pansiyon' }, 9500);
  assert.equal(one.hotelId, 'h1'); assert.equal(one.destination, 'Kaleiçi Pansiyon'); assert.equal(one.wishedPrice, 9500);
  assert.equal(m.hotelAlertRequest(stay, 0).wishedPrice, undefined);
});

test('D130: title, party and the search link of the alert', () => {
  const a = { origin: 'Antalya', destination: '*', travelDate: '2027-02-12', adults: 2, checkOut: '2027-02-15', rooms: 1, childrenAges: [5, 9] };
  assert.equal(m.hotelAlertTitle(a), 'Antalya, tüm oteller');
  assert.equal(m.hotelAlertTitle({ ...a, hotelId: 'h1', destination: 'Kaleiçi Pansiyon' }), 'Kaleiçi Pansiyon (Antalya)');
  assert.equal(m.hotelAlertParty(a), '2 yetişkin, 2 çocuk, 1 oda');
  assert.equal(m.hotelAlertQuery(a), 'checkIn=2027-02-12&checkOut=2027-02-15&rooms=1&adults=2&childrenAges=5&childrenAges=9&city=Antalya');
});

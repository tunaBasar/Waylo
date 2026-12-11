import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/trip-context.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const t = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const TODAY = '2026-12-11';
const BJV = { code: 'BJV', title: 'Milas-Bodrum (BJV)' };
const hotelStay = () => t.mergeTrip(null, { city: 'Bodrum', start: '2026-12-18', end: '2026-12-21', adults: 2 }, 'HOTEL', 1);

test('merge: a hotel stay writes city, dates and adults', () => {
  const c = hotelStay();
  assert.deepEqual(c, { city: 'Bodrum', start: '2026-12-18', end: '2026-12-21', adults: 2, source: 'HOTEL', at: 1 });
});

test('merge: a car search keeps adults and origin', () => {
  const withOrigin = t.mergeTrip(hotelStay(), { origin: { city: 'İzmir' } }, 'BUS', 2);
  const c = t.mergeTrip(withOrigin, { city: 'Bodrum', start: '2026-12-18', end: '2026-12-20' }, 'CAR', 3);
  assert.equal(c.adults, 2);
  assert.deepEqual(c.origin, { city: 'İzmir' });
  assert.equal(c.end, '2026-12-20');
  assert.equal(c.source, 'CAR');
  assert.equal(c.at, 3);
});

test('merge: a new city without an airport drops the airport; the same city keeps it', () => {
  const withAir = t.mergeTrip(hotelStay(), { city: 'Bodrum', airport: BJV }, 'FLIGHT', 2);
  assert.deepEqual(t.mergeTrip(withAir, { city: 'bodrum' }, 'HOTEL', 3).airport, BJV);
  const moved = t.mergeTrip(withAir, { city: 'Antalya' }, 'HOTEL', 3);
  assert.equal(moved.airport, undefined);
  assert.equal(moved.city, 'Antalya');
});

test('merge: a new airport without a city drops the city', () => {
  const c = t.mergeTrip(hotelStay(), { airport: { code: 'AYT', title: 'Antalya (AYT)' } }, 'FLIGHT', 2);
  assert.equal(c.city, undefined);
  assert.equal(c.airport.code, 'AYT');
});

test('merge: a one-way flight removes the end', () => {
  const c = t.mergeTrip(hotelStay(), { airport: BJV, city: 'Bodrum', start: '2026-12-18', end: null }, 'FLIGHT', 2);
  assert.equal(c.end, undefined);
  assert.equal(c.start, '2026-12-18');
});

test('parseTrip: rejects junk and keeps a stored value', () => {
  assert.equal(t.parseTrip('nope'), null);
  assert.equal(t.parseTrip(JSON.stringify({ city: 'Bodrum' })), null);
  assert.deepEqual(t.parseTrip(JSON.stringify(hotelStay())), hotelStay());
});

test('validity: past days dropped, end <= start drops end', () => {
  assert.deepEqual(t.validDates({ start: '2026-12-10', end: '2026-12-12' }, TODAY), { end: '2026-12-12' });
  assert.deepEqual(t.validDates({ start: '2026-12-18', end: '2026-12-18' }, TODAY), { start: '2026-12-18' });
  assert.deepEqual(t.validDates({ start: '2026-12-11', end: '2026-12-13' }, TODAY), { start: '2026-12-11', end: '2026-12-13' });
});

test('hotel prefill: end missing gives one night; adults clamped', () => {
  const c = t.mergeTrip(null, { city: 'Bodrum', start: '2026-12-31', adults: 14 }, 'BUS', 1);
  assert.deepEqual(t.hotelPrefill(c, TODAY), { city: 'Bodrum', checkIn: '2026-12-31', checkOut: '2027-01-01', adults: 10 });
});

test('flight prefill: Bodrum stay resolves the single airport, round trip, adults', () => {
  const p = t.flightPrefill(hotelStay(), TODAY, [{ iataCode: 'BJV', name: 'Milas-Bodrum', city: 'Bodrum' }, { iataCode: 'ADB', name: 'Adnan Menderes', city: 'İzmir' }], null);
  assert.deepEqual(p, { to: BJV, date: '2026-12-18', returnDate: '2026-12-21', round: true, adults: 2 });
});

test('flight prefill: several or no airports leave the destination empty; no end is one-way', () => {
  const c = t.mergeTrip(null, { city: 'İstanbul', start: '2026-12-18' }, 'BUS', 1);
  const two = [{ iataCode: 'IST', name: 'İstanbul', city: 'İstanbul' }, { iataCode: 'SAW', name: 'Sabiha Gökçen', city: 'Istanbul' }];
  const p = t.flightPrefill(c, TODAY, two, null);
  assert.equal(p.to, undefined);
  assert.equal(p.round, false);
  assert.equal(t.flightPrefill(c, TODAY, [], null).to, undefined);
});

test('flight prefill: stored airports win, adults clamped to 9', () => {
  const c = t.mergeTrip(null, { airport: BJV, origin: { airport: { code: 'IST', title: 'İstanbul (IST)' } }, adults: 12 }, 'FLIGHT', 1);
  const p = t.flightPrefill(c, TODAY, null, null);
  assert.equal(p.to.code, 'BJV');
  assert.equal(p.from.code, 'IST');
  assert.equal(p.adults, 9);
});

test('bus prefill: case and Turkish-letter insensitive match with terminal cities', () => {
  const c = t.mergeTrip(hotelStay(), { origin: { city: 'izmir' } }, 'BUS', 2);
  const p = t.busPrefill(c, TODAY, ['Bodrum', 'Bodrum Gümbet'], ['İzmir']);
  assert.deepEqual(p, { to: 'Bodrum', from: 'İzmir', date: '2026-12-18', adults: 2 });
  assert.equal(t.busPrefill(c, TODAY, ['Muğla'], null).to, undefined);
});

test('car prefill: planner times, default length without an end', () => {
  assert.deepEqual(t.carPrefill(hotelStay(), TODAY, ['Bodrum']), {
    city: 'Bodrum', pickupDate: '2026-12-18', pickupTime: '12:00', returnDate: '2026-12-21', returnTime: '10:00',
  });
  const noEnd = t.mergeTrip(null, { city: 'Bodrum', start: '2026-12-18' }, 'BUS', 1);
  assert.equal(t.carPrefill(noEnd, TODAY, [], 3).returnDate, '2026-12-21');
  assert.equal(t.carPrefill(noEnd, TODAY, [], 3).city, undefined);
});

test('bus empty decision: route, date with nearest day, unknown', () => {
  assert.deepEqual(t.busEmptyDecision(null, '2026-12-18'), { kind: 'unknown' });
  assert.deepEqual(t.busEmptyDecision([], '2026-12-18'), { kind: 'unknown' });
  const none = [{ date: '2026-12-17', minPrice: null }, { date: '2026-12-18', minPrice: null }];
  assert.deepEqual(t.busEmptyDecision(none, '2026-12-18'), { kind: 'route' });
  const some = [
    { date: '2026-12-15', minPrice: 500 }, { date: '2026-12-18', minPrice: null },
    { date: '2026-12-19', minPrice: 600 }, { date: '2026-12-21', minPrice: 400 },
  ];
  assert.deepEqual(t.busEmptyDecision(some, '2026-12-18'), { kind: 'date', nearest: '2026-12-19' });
  const tie = [{ date: '2026-12-17', minPrice: 1 }, { date: '2026-12-19', minPrice: 1 }];
  assert.equal(t.busEmptyDecision(tie, '2026-12-18').nearest, '2026-12-17');
});

test('nearest day text', () => {
  assert.equal(t.nearestBusText('2026-12-19'), 'En yakın sefer: 19 Aralık Cumartesi');
  assert.equal(t.nearestBusText('2026-12-18'), 'En yakın sefer: 18 Aralık Cuma');
});

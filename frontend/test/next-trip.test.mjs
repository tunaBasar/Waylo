import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/next-trip.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
});
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

// Monday 14 Dec 2026, 13:00 in Istanbul
const NOW = new Date('2026-12-14T10:00:00Z');

const flight = (id, departureAt, extra = {}) => ({
  id, vertical: 'FLIGHT', description: 'WD2012 IST-AYT, 18.12.2026 06:30',
  flight: { flightNumber: 'WD2012', departureAt, arrivalAt: departureAt.replace('T03:30', 'T04:45') }, ...extra,
});
const hotel = (id, checkIn, checkOut) => ({
  id, vertical: 'HOTEL', description: `Deniz Otel · Standart oda · ${checkIn}-${checkOut}, 2 gece, 1 oda`, checkIn, checkOut,
});
const bus = (id, pickupAt, returnAt = null) => ({ id, vertical: 'BUS', description: 'İstanbul - Ankara', pickupAt, returnAt });
const order = (id, items, status = 'CONFIRMED', extra = {}) => ({ id, status, items, ...extra });
const countdown = (orders, now = NOW) => m.tripCountdown(m.nextTrip(orders, now), now);

test('nextTrip: null without a confirmed item that has not ended', () => {
  assert.equal(m.nextTrip([], NOW), null);
  assert.equal(m.nextTrip(undefined, NOW), null);
  assert.equal(m.nextTrip([order('p', [flight('f', '2026-12-18T03:30:00Z')], 'PENDING')], NOW), null);
  assert.equal(m.nextTrip([order('a', [hotel('h', '2026-12-10', '2026-12-13')])], NOW), null);
  assert.equal(m.nextTrip([order('a', [{ id: 'h', vertical: 'HOTEL', description: 'Otel' }])], NOW), null);
});

test('nextTrip: soonest item wins, cancelled items never count, shared orders count', () => {
  const t = m.nextTrip([
    order('a', [flight('f', '2026-12-18T03:30:00Z')]),
    order('b', [{ ...bus('b1', '2026-12-15T22:00:00'), cancelOutcome: 'REFUND' }, bus('b2', '2026-12-16T22:00:00')], 'CONFIRMED', { shared: true }),
  ], NOW);
  assert.equal(t.order.id, 'b');
  assert.equal(t.item.id, 'b2');
  assert.equal(t.vertical, 'BUS');
});

test('countdown by Istanbul calendar days', () => {
  assert.equal(countdown([order('a', [bus('b', '2026-12-14T20:00:00')])]), 'Bugün');
  assert.equal(countdown([order('a', [bus('b', '2026-12-15T08:00:00')])]), 'Yarın');
  assert.equal(countdown([order('a', [flight('f', '2026-12-18T03:30:00Z')])]), '4 gün sonra');
  assert.equal(countdown([order('a', [hotel('h', '2026-12-20', '2026-12-22')])]), '6 gün sonra');
  // 23:30 Istanbul, departure 00:30 Istanbul on the next day while UTC is still the same day
  assert.equal(countdown([order('a', [flight('f', '2026-12-14T21:30:00Z')])], new Date('2026-12-14T20:30:00Z')), 'Yarın');
});

test('ongoing stay or rental reads Devam ediyor', () => {
  assert.equal(countdown([order('a', [hotel('h', '2026-12-12', '2026-12-14'), flight('f', '2026-12-18T03:30:00Z')])]), 'Devam ediyor');
  const car = { id: 'c', vertical: 'CAR', description: 'Fiat Egea', pickupAt: '2026-12-13T10:00:00', returnAt: '2026-12-16T10:00:00' };
  assert.equal(countdown([order('a', [car])]), 'Devam ediyor');
});

test('title from the fields the item has', () => {
  assert.equal(m.NEXT_TRIP_TITLE, 'Yaklaşan yolculuğunuz');
  assert.equal(m.tripTitle(flight('f', '2026-12-18T03:30:00Z', {
    flight: { flightNumber: 'WD2012', departureAt: '2026-12-18T03:30:00Z',
      segments: [{ departureAirport: 'IST', arrivalAirport: 'ESB' }, { departureAirport: 'ESB', arrivalAirport: 'AYT' }] },
  })), 'IST → AYT · WD2012');
  assert.equal(m.tripTitle(flight('f', '2026-12-18T03:30:00Z')), 'WD2012 IST-AYT, 18.12.2026 06:30');
  assert.equal(m.tripTitle(hotel('h', '2026-12-20', '2026-12-22')), 'Deniz Otel');
  assert.equal(m.tripTitle({ vertical: 'HOTEL', description: '20.12.2026-22.12.2026, 2 gece, 1 oda' }), '20.12.2026-22.12.2026, 2 gece, 1 oda');
  assert.equal(m.tripTitle(bus('b', '2026-12-15T22:00:00')), 'İstanbul - Ankara');
});

test('date lines', () => {
  assert.equal(m.tripDateLine(m.nextTrip([order('a', [flight('f', '2026-12-18T03:30:00Z')])], NOW)), '18 Aralık Cuma, 06:30');
  assert.equal(m.tripDateLine(m.nextTrip([order('a', [bus('b', '2026-12-15T22:00:00')])], NOW)), '15 Aralık Salı, 22:00');
  assert.equal(m.tripDateLine(m.nextTrip([order('a', [hotel('h', '2026-12-20', '2026-12-22')])], NOW)), '20-22 Aralık, 2 gece');
  assert.equal(m.tripDateLine(m.nextTrip([order('a', [hotel('h', '2026-12-30', '2027-01-02')])], NOW)), '30 Aralık-2 Ocak, 3 gece');
});

test('a foreign flight shows the departure airport\'s own hour (hog 01.01)', () => {
  const f = flight('k', '2026-12-18T02:05:00Z');
  f.flight.departureLocal = '2026-12-18T03:05:00';
  assert.equal(m.tripDateLine(m.nextTrip([order('a', [f])], NOW)), '18 Aralık Cuma, 03:05');
});

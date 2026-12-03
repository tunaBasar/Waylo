import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/recent-searches.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const hotel = (city, checkIn = '2026-12-06', checkOut = '2026-12-08') => ({ city, checkIn, checkOut, rooms: 1, adults: 2, childrenAges: [] });
const flight = { from: 'IST', to: 'ADB', fromLabel: 'Istanbul Havalimani', toLabel: 'Izmir Adnan Menderes', date: '2026-12-06' };
const car = { pickupBranchId: 'b1', returnBranchId: 'b2', pickupLabel: 'Antalya Havalimani', returnLabel: 'Antalya Merkez', pickupAt: '2026-12-06T10:00:00', returnAt: '2026-12-09T10:00:00' };

test('addRecent: newest first, same search moves to front, max 5', () => {
  let list = [];
  for (const c of ['A', 'B', 'C', 'D', 'E', 'F']) list = m.addRecent(list, hotel(c));
  assert.deepEqual(list.map(e => e.city), ['F', 'E', 'D', 'C', 'B']);
  list = m.addRecent(list, hotel('C'));
  assert.deepEqual(list.map(e => e.city), ['C', 'F', 'E', 'D', 'B']);
});

test('dropPast removes entries before today', () => {
  const list = [hotel('A', '2026-11-28', '2026-11-30'), hotel('B', '2026-11-29', '2026-12-01')];
  assert.deepEqual(m.dropPast('hotel', list, '2026-11-29').map(e => e.city), ['B']);
});

test('parseRecent: malformed storage is empty, bad entries skipped, past dropped', () => {
  assert.deepEqual(m.parseRecent(null, '2026-11-29'), { hotel: [], flight: [], car: [], bus: [] });
  assert.deepEqual(m.parseRecent('{not json', '2026-11-29'), { hotel: [], flight: [], car: [], bus: [] });
  assert.deepEqual(m.parseRecent('[1]', '2026-11-29'), { hotel: [], flight: [], car: [], bus: [] });
  const raw = JSON.stringify({ hotel: [hotel('A'), { city: 'x' }, hotel('Old', '2026-01-01', '2026-01-02')], flight: [flight], car: 'oops' });
  const out = m.parseRecent(raw, '2026-11-29');
  assert.deepEqual(out.hotel.map(e => e.city), ['A']);
  assert.equal(out.flight.length, 1);
  assert.deepEqual(out.car, []);
});

test('chip texts and labels', () => {
  assert.equal(m.chipText('hotel', hotel('Istanbul')), 'Istanbul \u00b7 6-8 Ara \u00b7 2 yetişkin');
  assert.equal(m.chipText('hotel', hotel('Istanbul', '2026-11-30', '2026-12-02')), 'Istanbul \u00b7 30 Kas-2 Ara \u00b7 2 yetişkin');
  assert.equal(m.chipLabel('hotel', hotel('Istanbul')), 'Son arama: Istanbul, 6-8 Aralık, 2 yetişkin');
  assert.equal(m.chipText('flight', flight), 'IST \u2192 ADB \u00b7 6 Ara');
  assert.equal(m.chipLabel('flight', flight), 'Son arama: Istanbul Havalimani - Izmir Adnan Menderes, 6 Aralık');
  assert.equal(m.chipText('car', car), 'Antalya Havalimani \u00b7 6 Ara 10:00');
  assert.equal(m.chipLabel('car', car), 'Son arama: Antalya Havalimani, 6 Aralık 10:00');
});

test('flight recent: adults optional, old entries mean 1, chip shows count above 1', () => {
  const out = m.parseRecent(JSON.stringify({ flight: [flight, { ...flight, to: 'AYT', adults: 3 }, { ...flight, to: 'BJV', adults: 99 }, { ...flight, to: 'ESB', adults: 'x' }] }), '2026-11-29').flight;
  assert.deepEqual(out.map(e => e.adults), [1, 3, 9, 1]);
  assert.equal(m.flightRecentAdults(flight), 1);
  assert.equal(m.chipText('flight', flight), 'IST \u2192 ADB \u00b7 6 Ara');
  assert.equal(m.chipText('flight', { ...flight, adults: 2 }), 'IST \u2192 ADB \u00b7 6 Ara \u00b7 2 yolcu');
  assert.equal(m.chipLabel('flight', { ...flight, adults: 2 }), 'Son arama: Istanbul Havalimani - Izmir Adnan Menderes, 6 Aralık, 2 yolcu');
  assert.equal(m.addRecent([{ ...flight, adults: 1 }], { ...flight, adults: 1 }).length, 1);
  assert.equal(m.addRecent([{ ...flight, adults: 1 }], { ...flight, adults: 2 }).length, 2);
});

test('bus kind: validation, past drop, dedupe, chip texts', () => {
  const bus = { fromCity: 'Ankara', toCity: 'Izmir', date: '2026-12-06' };
  const raw = JSON.stringify({ bus: [bus, { fromCity: 'A' }, { ...bus, date: '2026-01-01' }] });
  assert.deepEqual(m.parseRecent(raw, '2026-11-29').bus, [bus]);
  assert.equal(m.addRecent([bus], { ...bus }).length, 1);
  assert.equal(m.chipText('bus', bus), 'Ankara -> Izmir \u00b7 6 Ara');
  assert.equal(m.chipLabel('bus', bus), 'Son arama: Ankara - Izmir, 6 Aralık');
  assert.equal(m.firstDate('bus', bus), '2026-12-06');
});

test('storage helpers are safe without window (SSR)', () => {
  assert.deepEqual(m.loadRecent('hotel'), []);
  assert.deepEqual(m.saveRecent('hotel', hotel('A')), []);
  m.clearRecent('hotel');
  m.clearAllRecent();
});

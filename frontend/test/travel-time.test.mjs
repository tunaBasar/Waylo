import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/travel-time.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('85 minute flight', () => {
  const min = m.travelMinutes('2026-12-08T08:45:00Z', '2026-12-08T10:10:00Z');
  assert.equal(min, 85);
  assert.equal(m.durationText(min), '1 sa 25 dk');
  assert.equal(m.arrivalDayOffset('2026-12-08T08:45:00Z', '2026-12-08T10:10:00Z'), 0);
});

test('overnight bus 6 h 30 min with +1', () => {
  const min = m.travelMinutes('2026-12-08T22:30:00', '2026-12-09T05:00:00');
  assert.equal(min, 390);
  assert.equal(m.durationText(min), '6 sa 30 dk');
  assert.equal(m.arrivalDayOffset('2026-12-08T22:30:00', '2026-12-09T05:00:00'), 1);
});

test('45 minutes and exactly 1 hour', () => {
  assert.equal(m.durationText(45), '45 dk');
  assert.equal(m.durationText(60), '1 sa');
});

test('flight 23:30 Istanbul arriving 00:40 Istanbul is +1', () => {
  assert.equal(m.arrivalDayOffset('2026-12-08T20:30:00Z', '2026-12-08T21:40:00Z'), 1);
  assert.equal(m.travelMinutes('2026-12-08T20:30:00Z', '2026-12-08T21:40:00Z'), 70);
});

test('flight 21:00Z to 22:00Z is 0 (both next day in Istanbul)', () => {
  assert.equal(m.arrivalDayOffset('2026-12-08T21:00:00Z', '2026-12-08T22:00:00Z'), 0);
});

test('orderTravelText bus overnight with next-day marker', () => {
  assert.equal(
    m.orderTravelText('2026-12-08T22:30:00', '2026-12-09T05:00:00', 'bus'),
    'Varış 05:00 (ertesi gün) · 6 sa 30 dk',
  );
});

test('orderTravelText flight same day, nonstop', () => {
  assert.equal(
    m.orderTravelText('2026-12-08T08:45:00Z', '2026-12-08T10:10:00Z', 'flight'),
    'Varış 13:10 · 1 sa 25 dk · Aktarmasız',
  );
});

test('orderTravelText flight crossing Istanbul midnight', () => {
  assert.equal(
    m.orderTravelText('2026-12-08T20:30:00Z', '2026-12-08T21:40:00Z', 'flight'),
    'Varış 00:40 (ertesi gün) · 1 sa 10 dk · Aktarmasız',
  );
});

test('orderTravelText returns null for missing or invalid times', () => {
  assert.equal(m.orderTravelText('2026-12-08T08:45:00Z', null, 'flight'), null);
  assert.equal(m.orderTravelText('2026-12-08T10:10:00Z', '2026-12-08T08:45:00Z', 'flight'), null);
});

// hog 01.01 (order #353e22f8): the order card said 'Varış 12:10 (ertesi gün) · 16 sa 50 dk · Aktarmasız' for IST-LHR via BCN
test('order flight line: domestic direct, abroad direct, one stop over midnight, old order without segments', () => {
  const own = m.orderFlightText({ departureAt: '2027-02-10T05:30:00Z', arrivalAt: '2027-02-10T06:45:00Z' }, 'Aktarmasız', true);
  assert.equal(own, 'Varış 09:45 · 1 sa 15 dk · Aktarmasız');
  const cgn = m.orderFlightText({ departureAt: '2027-02-05T02:05:00Z', arrivalAt: '2027-02-05T05:54:00Z', departureLocal: '2027-02-05T03:05:00', arrivalLocal: '2027-02-05T08:54:00' }, 'Aktarmasız', false);
  assert.equal(cgn, 'Varış 08:54 · 3 sa 49 dk · Aktarmasız');
  const bcn = m.orderFlightText({ departureAt: '2027-02-10T16:20:00Z', arrivalAt: '2027-02-11T09:10:00Z',
    segments: [{ departureLocal: '2027-02-10T19:20:00', arrivalLocal: '2027-02-10T21:40:00' }, { departureLocal: '2027-02-11T08:10:00', arrivalLocal: '2027-02-11T09:10:00' }] },
    '1 aktarma (BCN, 10 sa 30 dk)', false);
  assert.equal(bcn, 'Varış 09:10 (ertesi gün) · 16 sa 50 dk · 1 aktarma (BCN, 10 sa 30 dk)');
  const old = m.orderFlightText({ departureAt: '2027-02-10T16:20:00Z', arrivalAt: '2027-02-11T09:10:00Z' }, 'Aktarmasız', false);
  assert.equal(old, '16 sa 50 dk · Aktarmasız', 'no wrong arrival hour when the local hour is unknown');
  assert.equal(m.orderFlightText({ departureAt: null, arrivalAt: null }, 'Aktarmasız', true), null);
  // hog 01.01: an old supplier order without segments leaves the stops out
  assert.equal(m.orderFlightText({ departureAt: '2027-02-10T16:20:00Z', arrivalAt: '2027-02-11T09:10:00Z' }, '', false), '16 sa 50 dk');
  assert.equal(m.orderFlightText({ departureAt: '2027-02-10T16:20:00Z', arrivalAt: '2027-02-11T09:10:00Z', arrivalLocal: '2027-02-11T09:10:00', departureLocal: '2027-02-10T19:20:00' }, '', false), 'Varış 09:10 (ertesi gün) · 16 sa 50 dk');
});

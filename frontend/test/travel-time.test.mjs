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
    'Varis 05:00 (ertesi gun) · 6 sa 30 dk',
  );
});

test('orderTravelText flight same day, nonstop', () => {
  assert.equal(
    m.orderTravelText('2026-12-08T08:45:00Z', '2026-12-08T10:10:00Z', 'flight'),
    'Varis 13:10 · 1 sa 25 dk · Aktarmasiz',
  );
});

test('orderTravelText flight crossing Istanbul midnight', () => {
  assert.equal(
    m.orderTravelText('2026-12-08T20:30:00Z', '2026-12-08T21:40:00Z', 'flight'),
    'Varis 00:40 (ertesi gun) · 1 sa 10 dk · Aktarmasiz',
  );
});

test('orderTravelText returns null for missing or invalid times', () => {
  assert.equal(m.orderTravelText('2026-12-08T08:45:00Z', null, 'flight'), null);
  assert.equal(m.orderTravelText('2026-12-08T10:10:00Z', '2026-12-08T08:45:00Z', 'flight'), null);
});

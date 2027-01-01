// 01.01.2027: the live list showed flight hours in UTC (03:30 for a 06:30 flight), because the server sends instants ("…Z").
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const load = async (file) => {
  const src = await readFile(new URL(file, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
};
const time = await load('../src/lib/flight-time.ts');
const names = await load('../src/lib/a11y-names.ts');

test('an instant of the server is read in Turkish time, on every device', () => {
  assert.equal(time.flightClock('2027-02-06T03:30:00Z'), '06:30');
  assert.deepEqual(time.flightWallClock('2027-02-05T21:10:00Z'), { day: '2027-02-06', clock: '00:10' });
  assert.match(names.selectFlightName('WD1', '2027-02-06T03:30:00Z', '2027-02-06T04:55:00Z', 1699, 'TRY'), /06:30 - 07:55/);
});

test('a wall clock stays as it is written, with or without the offset of the place', () => {
  assert.equal(time.flightClock('2027-02-06T06:30:00'), '06:30');
  assert.equal(time.flightClock('2027-02-06T08:10:00+01:00'), '08:10');
  assert.equal(time.flightClock(''), '');
});

test('no customer screen cuts the hour of a flight out of the text by itself', async () => {
  for (const f of ['components/FlightGroupCard.tsx', 'app/(customer)/plan/transport/page.tsx', 'app/(customer)/flights/offer/page.tsx']) {
    const src = await readFile(new URL(`../src/${f}`, import.meta.url), 'utf8');
    assert.ok(src.includes("from '@/lib/flight-time'"), f);
    assert.ok(!/T\(\\d\{2\}:\\d\{2\}\)/.test(src), f);
  }
});

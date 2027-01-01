import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// lib/stay-from-trip (i4-cift 01.01.2027): a hotel opened without dates takes the trip of its city, else no dates.
async function load() {
  const source = await readFile(new URL('../src/lib/stay-from-trip.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const TODAY = '2027-01-01';

test('the couple searched 20 to 22 February for 2 in Antalya: a favourite in Antalya opens with that stay', async () => {
  const { stayFromTrip } = await load();
  assert.deepEqual(stayFromTrip({ city: 'antalya', start: '2027-02-20', end: '2027-02-22', adults: 2 }, 'Antalya', TODAY),
    { checkIn: '2027-02-20', checkOut: '2027-02-22', adults: 2, childrenAges: [] });
  assert.equal(stayFromTrip({ city: 'İstanbul', start: '2027-02-20', end: '2027-02-22', adults: 2 }, 'istanbul', TODAY)?.adults, 2);
});

test('another city, a past or broken stay, no trip: no dates (null)', async () => {
  const { stayFromTrip } = await load();
  assert.equal(stayFromTrip({ city: 'İzmir', start: '2027-02-20', end: '2027-02-22' }, 'Antalya', TODAY), null);
  assert.equal(stayFromTrip({ city: 'Antalya', start: '2026-12-20', end: '2026-12-22' }, 'Antalya', TODAY), null);
  assert.equal(stayFromTrip({ city: 'Antalya', start: '2027-02-22', end: '2027-02-20' }, 'Antalya', TODAY), null);
  assert.equal(stayFromTrip(null, 'Antalya', TODAY), null);
  assert.equal(stayFromTrip({ city: 'Antalya', start: '2027-02-20', end: '2027-02-22' }, 'Antalya', TODAY)?.adults, 2);
});

test('the app twin is the same file apart from its header line', async () => {
  const body = s => s.split('\n').filter(l => !l.includes('twin of')).join('\n');
  const web = await readFile(new URL('../src/lib/stay-from-trip.ts', import.meta.url), 'utf8');
  const app = await readFile(new URL('../../mobile/src/features/hotel/stayFromTrip.ts', import.meta.url), 'utf8');
  assert.equal(body(app), body(web));
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// D115 follow-up (FLIGHT-CHILDREN-CONTRACT 5): a family party survives the trip context, recent searches and planner legs.
const load = async (path) => {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
};
const t = await load('../src/lib/trip-context.ts');
const r = await load('../src/lib/recent-searches.ts');
const fr = await load('../src/lib/flight-round.ts').catch(() => null);

const TODAY = '2026-12-11';
const BJV = { code: 'BJV', title: 'Milas-Bodrum (BJV)' };

test('trip: a flight writes the ages, a hotel keeps them, the flight prefill gives them back', () => {
  const f = t.mergeTrip(null, { airport: BJV, start: '2026-12-20', adults: 2, childAges: [8], infantAges: [0] }, 'FLIGHT', 1);
  assert.deepEqual(f.childAges, [8]);
  const h = t.mergeTrip(f, { city: 'Bodrum', adults: 2 }, 'HOTEL', 2);
  assert.deepEqual(h.childAges, [8]);
  assert.deepEqual(h.infantAges, [0]);
  const p = t.flightPrefill(h, TODAY, null, null);
  assert.equal(p.adults, 2);
  assert.deepEqual(p.childAges, [8]);
  assert.deepEqual(p.infantAges, [0]);
  assert.deepEqual(t.parseTrip(JSON.stringify(h)), h);
});

test('trip: null or [] removes the ages, an invalid list is dropped, adult-only stays as before', () => {
  const f = t.mergeTrip(null, { airport: BJV, adults: 2, childAges: [8], infantAges: [0] }, 'FLIGHT', 1);
  const cleared = t.mergeTrip(f, { airport: BJV, adults: 2, childAges: null, infantAges: [] }, 'FLIGHT', 2);
  assert.equal(cleared.childAges, undefined);
  assert.equal(cleared.infantAges, undefined);
  assert.equal(t.mergeTrip(null, { childAges: [18] }, 'FLIGHT', 1).childAges, undefined);
  // D119: old 2..11 values and the new 12..17 ones are kept
  assert.deepEqual(t.mergeTrip(null, { childAges: [15, 11] }, 'FLIGHT', 1).childAges, [15, 11]);
  const plain = t.mergeTrip(null, { city: 'Bodrum', adults: 2 }, 'HOTEL', 1);
  assert.deepEqual(plain, { city: 'Bodrum', adults: 2, source: 'HOTEL', at: 1 });
  assert.equal('childAges' in t.flightPrefill(plain, TODAY, null, null), false);
});

test('trip: the prefill drops infants beyond the adults', () => {
  const c = t.mergeTrip(null, { adults: 1, infantAges: [0, 1] }, 'FLIGHT', 1);
  assert.equal(t.flightPrefill(c, TODAY, null, null).infantAges, undefined);
});

test('tripFlightAges fits the leg adults', () => {
  assert.deepEqual(t.tripFlightAges(null, 2), {});
  assert.deepEqual(t.tripFlightAges({}, 2), {});
  assert.deepEqual(t.tripFlightAges({ childAges: [8, 4], infantAges: [1] }, 2), { childAges: [8, 4], infantAges: [1] });
  assert.deepEqual(t.tripFlightAges({ infantAges: [0, 1] }, 1), {});
  assert.deepEqual(t.tripFlightAges({ childAges: [5, 6] }, 8), {});
});

const flight = { from: 'IST', to: 'ADB', fromLabel: 'Istanbul Havalimani', toLabel: 'Izmir Adnan Menderes', date: '2026-12-06' };

test('recent: old and adult-only entries unchanged', () => {
  assert.deepEqual(r.flightRecentParty(flight), { adults: 1, childAges: [], infantAges: [] });
  assert.equal(r.chipText('flight', flight), 'IST \u2192 ADB \u00b7 6 Ara');
  assert.equal(r.chipText('flight', { ...flight, adults: 2 }), 'IST \u2192 ADB \u00b7 6 Ara \u00b7 2 yolcu');
  assert.deepEqual(r.parseRecent(JSON.stringify({ flight: [flight] }), '2026-11-29').flight, [{ ...flight, adults: 1 }]);
  assert.deepEqual(r.flightRecentAgesField({ childAges: [], infantAges: [] }), {});
});

test('recent: ages are stored, parsed, replayed and shown', () => {
  const fam = { ...flight, adults: 1, childAges: [8], infantAges: [1] };
  assert.deepEqual(r.parseRecent(JSON.stringify({ flight: [fam] }), '2026-11-29').flight, [fam]);
  assert.deepEqual(r.flightRecentParty(fam), { adults: 1, childAges: [8], infantAges: [1] });
  assert.equal(r.flightRecentPartyText(fam), '1 yetişkin, 1 çocuk, 1 bebek');
  assert.equal(r.chipText('flight', fam), 'IST \u2192 ADB \u00b7 6 Ara \u00b7 1 yetişkin, 1 çocuk, 1 bebek');
  assert.equal(r.chipLabel('flight', { ...fam, adults: 2, infantAges: [] }), 'Son arama: Istanbul Havalimani - Izmir Adnan Menderes, 6 Aralık, 2 yetişkin, 1 çocuk');
  assert.equal(r.addRecent([flight], { ...flight, childAges: [5] }).length, 2);
});

test('recent: an invalid mix falls back to the adults', () => {
  const out = r.parseRecent(JSON.stringify({ flight: [{ ...flight, adults: 2, childAges: [18], infantAges: [0] }, { ...flight, to: 'AYT', infantAges: [0, 1] }] }), '2026-11-29').flight;
  assert.deepEqual(out, [{ ...flight, adults: 2 }, { ...flight, to: 'AYT', adults: 1 }]);
});

test('recent: D119 keeps old 2..11 and new 12..17 child ages', () => {
  const out = r.parseRecent(JSON.stringify({ flight: [{ ...flight, adults: 1, childAges: [8] }, { ...flight, to: 'AYT', adults: 1, childAges: [14, 17] }] }), '2026-11-29').flight;
  assert.deepEqual(out.map(x => x.childAges), [[8], [14, 17]]);
});

test('planner offer link carries the ages (offerHref)', { skip: !fr }, () => {
  assert.equal(fr.offerHref('o1', 2), '/flights/offer?id=o1&adults=2');
  assert.equal(fr.offerHref('o1', 2, undefined, { childAges: [8], infantAges: [0] }), '/flights/offer?id=o1&adults=2&childAges=8&infantAges=0');
});

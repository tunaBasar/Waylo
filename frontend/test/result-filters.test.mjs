import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/result-filters.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const f = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const row = o => o;
const r = (id, company, departure, arrival, price, cabin = 'ECONOMY') => ({ id, company, departure, arrival, price, cabin });
const ids = list => list.map(x => x.id);

const day = [
  r('a', 'Mavi Ufuk Hava Yolları', '2026-12-08T07:00:00Z', '2026-12-08T08:30:00Z', 1200), // 10:00 Istanbul, 90 min
  r('b', 'Anadolu Kanatları', '2026-12-08T03:00:00Z', '2026-12-08T04:00:00Z', 1200), // 06:00, 60 min
  r('c', 'Mavi Ufuk Hava Yolları', '2026-12-08T15:00:00Z', '2026-12-08T16:00:00Z', 900, 'BUSINESS'), // 18:00, 60 min
  r('d', 'Çınar Air', '2026-12-07T21:00:00Z', '2026-12-07T22:10:00Z', 1500), // 00:00 on the 8th, 70 min
];

test('sort: cheapest first, equal prices by departure', () => {
  assert.deepEqual(ids(f.sortRows(day, 'price', row)), ['c', 'b', 'a', 'd']);
});

test('sort: earliest and latest departure, ties by price', () => {
  assert.deepEqual(ids(f.sortRows(day, 'early', row)), ['d', 'b', 'a', 'c']);
  assert.deepEqual(ids(f.sortRows(day, 'late', row)), ['c', 'a', 'b', 'd']);
  const same = [r('x', 'A', '2026-12-08T07:00:00Z', '2026-12-08T08:00:00Z', 500), r('y', 'B', '2026-12-08T07:00:00Z', '2026-12-08T08:00:00Z', 300)];
  assert.deepEqual(ids(f.sortRows(same, 'early', row)), ['y', 'x']);
  assert.deepEqual(ids(f.sortRows(same, 'late', row)), ['y', 'x']);
});

test('sort: shortest travel time, ties by price', () => {
  assert.deepEqual(ids(f.sortRows(day, 'short', row)), ['c', 'b', 'd', 'a']);
});

test('sort is stable and does not mutate the input', () => {
  const same = [r('p', 'A', '2026-12-08T07:00:00Z', '2026-12-08T08:00:00Z', 100), r('q', 'A', '2026-12-08T07:00:00Z', '2026-12-08T08:00:00Z', 100)];
  assert.deepEqual(ids(f.sortRows(same, 'price', row)), ['p', 'q']);
  const copy = [...day];
  f.sortRows(day, 'short', row);
  assert.deepEqual(day, copy);
});

test('slot: Istanbul local time with the 00:00 and 23:59 edges', () => {
  assert.equal(f.slotOf('2026-12-08T00:00:00'), 'night');
  assert.equal(f.slotOf('2026-12-08T05:59:00'), 'night');
  assert.equal(f.slotOf('2026-12-08T06:00:00'), 'morning');
  assert.equal(f.slotOf('2026-12-08T11:59:00'), 'morning');
  assert.equal(f.slotOf('2026-12-08T12:00:00'), 'noon');
  assert.equal(f.slotOf('2026-12-08T17:59:00'), 'noon');
  assert.equal(f.slotOf('2026-12-08T18:00:00'), 'evening');
  assert.equal(f.slotOf('2026-12-08T23:59:00'), 'evening');
});

test('slot: a departure stored in UTC is read in Istanbul time', () => {
  assert.equal(f.slotOf('2026-12-07T21:00:00Z'), 'night'); // 00:00 Istanbul
  assert.equal(f.slotOf('2026-12-07T20:59:00Z'), 'evening'); // 23:59 Istanbul
  assert.equal(f.slotOf('2026-12-08T03:00:00Z'), 'morning'); // 06:00
  assert.equal(f.slotOf('2026-12-08T08:59:00Z'), 'morning'); // 11:59
  assert.equal(f.slotOf('2026-12-08T09:00:00+00:00'), 'noon');
  assert.equal(f.slotOf('2026-12-08T12:00:00+03:00'), 'noon');
});

test('filters: company, slot and cabin combine; empty means all', () => {
  const base = { ...f.DEFAULT_FILTERS };
  assert.equal(f.applyFilters(day, base, row).length, 4);
  assert.deepEqual(ids(f.applyFilters(day, { ...base, companies: ['Mavi Ufuk Hava Yolları'] }, row)), ['c', 'a']);
  assert.deepEqual(ids(f.applyFilters(day, { ...base, slots: ['morning', 'night'] }, row)), ['b', 'a', 'd']);
  assert.deepEqual(ids(f.applyFilters(day, { ...base, companies: ['Mavi Ufuk Hava Yolları'], slots: ['morning'] }, row)), ['a']);
  assert.deepEqual(ids(f.applyFilters(day, { ...base, cabin: 'BUSINESS' }, row)), ['c']);
  assert.deepEqual(ids(f.applyFilters(day, { ...base, companies: ['Çınar Air'], slots: ['noon'] }, row)), []);
});

test('company counts with Turkish order and label', () => {
  const counts = f.companyCounts(day, row);
  assert.deepEqual(counts, [
    { name: 'Anadolu Kanatları', count: 1 },
    { name: 'Çınar Air', count: 1 },
    { name: 'Mavi Ufuk Hava Yolları', count: 2 },
  ]);
  assert.equal(f.companyLabel({ name: 'Mavi Ufuk Hava Yolları', count: 3 }), 'Mavi Ufuk Hava Yolları (3)');
});

test('cabin options only when both Ekonomi and Business exist', () => {
  assert.deepEqual(f.cabinOptions(day, row).map(c => c.label), ['Ekonomi', 'Business']);
  assert.deepEqual(f.cabinOptions(day.filter(x => x.cabin === 'ECONOMY'), row), []);
  assert.deepEqual(f.cabinOptions([], row), []);
});

test('summary texts', () => {
  assert.equal(f.summaryText('flight', 7, 3), '7 uçuştan 3 tanesi gösteriliyor');
  assert.equal(f.summaryText('bus', 5, 2), '5 seferden 2 tanesi gösteriliyor');
  assert.equal(f.summaryText('bus', 5, 0), 'Bu filtrelerle sonuç yok.');
  assert.equal(f.summaryText('flight', 0, 0), '0 uçuştan 0 tanesi gösteriliyor');
});

test('URL: old links mean defaults, unknown values are dropped', () => {
  assert.deepEqual(f.decodeFilters('flight', new URLSearchParams('from=IST&to=AYT&date=2026-12-08')), f.DEFAULT_FILTERS);
  assert.deepEqual(f.decodeFilters('bus', new URLSearchParams('sort=cheap&slot=dawn&cabin=BUSINESS')), f.DEFAULT_FILTERS);
});

test('URL round trip keeps the search and the filters', () => {
  const base = new URLSearchParams('from=IST&to=AYT&date=2026-12-08&trip=round&returnDate=2026-12-12');
  const flt = { sort: 'short', companies: ['Mavi Ufuk Hava Yolları', 'Çınar Air'], slots: ['night', 'morning'], cabin: 'BUSINESS' };
  const q = f.encodeFilters('flight', base, flt);
  assert.equal(q.get('from'), 'IST');
  assert.equal(q.get('returnDate'), '2026-12-12');
  assert.deepEqual(q.getAll('airline'), ['Mavi Ufuk Hava Yolları', 'Çınar Air']);
  assert.deepEqual(q.getAll('slot'), ['morning', 'night']);
  const back = f.decodeFilters('flight', new URLSearchParams(q.toString()));
  assert.deepEqual(back, { ...flt, slots: ['morning', 'night'] });

  const bus = f.encodeFilters('bus', new URLSearchParams('from=Ankara&to=İzmir&date=2026-12-08'), { sort: 'early', companies: ['Kamil Koç'], slots: [], cabin: 'X' });
  assert.deepEqual(bus.getAll('company'), ['Kamil Koç']);
  assert.equal(bus.get('cabin'), null);
  assert.deepEqual(f.decodeFilters('bus', new URLSearchParams(bus.toString())), { sort: 'early', companies: ['Kamil Koç'], slots: [], cabin: null });
});

test('URL: defaults are left out and replaced values do not pile up', () => {
  const base = new URLSearchParams('from=IST&to=AYT&date=2026-12-08&sort=late&slot=noon&airline=X');
  assert.equal(f.encodeFilters('flight', base, f.DEFAULT_FILTERS).toString(), 'from=IST&to=AYT&date=2026-12-08');
  assert.equal(f.isDefault(f.DEFAULT_FILTERS), true);
  assert.deepEqual(f.toggle(['a'], 'a'), []);
  assert.deepEqual(f.toggle(['a'], 'b'), ['a', 'b']);
});

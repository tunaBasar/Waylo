import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/tour-search.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('web and app twins of the tour search are identical', async () => {
  const web = await readFile(new URL('../src/lib/tour-search.ts', import.meta.url), 'utf8');
  const app = await readFile(new URL('../../mobile/src/features/tours/tourSearch.ts', import.meta.url), 'utf8');
  assert.equal(app, web);
});

test('filters round-trip through the address, the old city key works, nonsense is dropped', async () => {
  const m = await load();
  const from = (q) => { const p = new URLSearchParams(q); return m.parseTourFilters(k => p.get(k)); };
  const f = from('to=Kapadokya&from=%C4%B0stanbul&dateFrom=2027-02-01&dateTo=2027-02-28&days=2-3&maxPrice=8000&sort=price&page=1');
  assert.equal(m.tourFiltersQuery(f), 'to=Kapadokya&from=%C4%B0stanbul&dateFrom=2027-02-01&dateTo=2027-02-28&days=2-3&maxPrice=8000&sort=price&page=1');
  assert.equal(from('city=Ankara').from, 'Ankara');
  assert.deepEqual(from('days=9&sort=cheap&maxPrice=-5&dateFrom=tomorrow&page=x'), m.EMPTY_FILTERS);
  const swapped = from('dateFrom=2027-03-10&dateTo=2027-03-01');
  assert.equal(swapped.dateFrom, '2027-03-01');
  assert.equal(m.tourFiltersQuery(m.EMPTY_FILTERS), '');
  assert.equal(m.activeFilterCount(f), 5);
});

test('api query maps days to minDays and maxDays and the departure city to city', async () => {
  const m = await load();
  const q = m.tourApiQuery({ ...m.EMPTY_FILTERS, from: 'Ankara', days: '7+', maxPrice: '8000' });
  assert.equal(q, 'page=0&size=12&city=Ankara&minDays=7&maxPrice=8000');
  assert.deepEqual(m.daysRange('4-6'), { minDays: 4, maxDays: 6 });
});

test('quick months: this month from today, then whole months, across the year end', async () => {
  const m = await load();
  const months = m.quickMonths('2026-11-20');
  assert.equal(months.length, 6);
  assert.deepEqual(months[0], { label: 'Kasım', dateFrom: '2026-11-20', dateTo: '2026-11-30' });
  assert.deepEqual(months[3], { label: 'Şubat', dateFrom: '2027-02-01', dateTo: '2027-02-28' });
});

test('the empty list names the filter to loosen', async () => {
  const m = await load();
  assert.equal(m.emptyToursText({ ...m.EMPTY_FILTERS, dateFrom: '2027-02-01', maxPrice: '10' }), 'Bu tarihlerde tur yok. Tarih aralığını genişletin.');
  assert.equal(m.emptyToursText({ ...m.EMPTY_FILTERS, to: 'Kaş' }), 'Kaş için tur yok. Başka bir yer deneyin.');
  assert.equal(m.emptyToursText(m.EMPTY_FILTERS), 'Şu anda yayında tur yok.');
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const src = await readFile(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}
const L = await load('../src/lib/bus-trip-list.ts');
const read = p => readFile(new URL(`../src/${p}`, import.meta.url), 'utf8');
const TODAY = '2027-01-01';
const params = s => L.readParams(k => new URLSearchParams(s).get(k));

test('views: Yaklaşan is today and the next 13 days, Bugün today, Geçmiş the 30 days before newest first, a date one day', () => {
  assert.deepEqual(L.tripQuery(params(''), TODAY), { from: '2027-01-01', to: '2027-01-14', order: 'asc', fromCity: null, toCity: null });
  assert.deepEqual(L.tripQuery(params('view=today'), TODAY), { from: TODAY, to: TODAY, order: 'asc', fromCity: null, toCity: null });
  assert.deepEqual(L.tripQuery(params('view=past'), TODAY), { from: '2026-12-02', to: '2026-12-31', order: 'desc', fromCity: null, toCity: null });
  assert.deepEqual(L.tripQuery(params('date=2027-03-05&line=Ankara|%C4%B0zmir'), TODAY),
    { from: '2027-03-05', to: '2027-03-05', order: 'asc', fromCity: 'Ankara', toCity: 'İzmir' });
  assert.equal(L.tripQuery(params('date=2026-12-20'), TODAY).order, 'desc');
  assert.equal(params('view=nonsense').view, 'upcoming');
  assert.equal(params('date=2027-3-5').view, 'upcoming');
});

test('filters round-trip through the URL', () => {
  for (const s of ['', '?view=today', '?view=past&line=Ankara%7CİZ', '?date=2027-03-05']) {
    const p = params(s);
    assert.deepEqual(params(L.writeParams(p)), p);
  }
  assert.equal(L.writeParams({ view: 'upcoming', date: null, line: null }), '');
});

test('page query, count text and appending a page', () => {
  const q = L.tripQuery(params('view=today&line=Ankara|İzmir'), TODAY);
  assert.equal(L.tripQueryString(q, 2), 'from=2027-01-01&to=2027-01-01&order=asc&page=2&size=50&fromCity=Ankara&toCity=%C4%B0zmir');
  assert.deepEqual(L.countText(50, 128), { text: '128 seferin 50 tanesi gösteriliyor', more: true });
  assert.deepEqual(L.countText(7, 7), { text: '7 sefer', more: false });
  assert.deepEqual(L.appendPage([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]).map(t => t.id), ['a', 'b', 'c']);
});

test('Biletler: Bugün first, status and search in the URL and in the server query', () => {
  const p = L.readBookingParams(k => new URLSearchParams('').get(k));
  assert.equal(p.view, 'today');
  assert.equal(L.bookingQueryString(p, TODAY, 0), 'from=2027-01-01&to=2027-01-01&order=asc&page=0&size=50');
  const q = L.readBookingParams(k => new URLSearchParams('view=past&status=CANCELLED&q=%23ABCD').get(k));
  assert.equal(L.bookingQueryString(q, TODAY, 1), 'from=2026-12-02&to=2026-12-31&order=desc&page=1&size=50&status=CANCELLED&q=%23ABCD');
  assert.equal(L.writeBookingParams(q), '?view=past&status=CANCELLED&q=%23ABCD');
  assert.deepEqual(L.readBookingParams(k => new URLSearchParams(L.writeBookingParams(q)).get(k)), q);
  assert.equal(L.bookingQueryString({ ...p, q: 'a' }, TODAY, 0).includes('q='), false);
  assert.deepEqual(L.countText(50, 80, 'bilet'), { text: '80 biletin 50 tanesi gösteriliyor', more: true });
});

test('users of the endpoint: the trips page asks one page, the bookings page only the trips of its bookings', async () => {
  const page = await read('app/partner/bus/trips/page.tsx');
  assert.match(page, /partnerBusApi\.tripPage\(organizationId, tripQueryString\(q, 0\)\)/);
  assert.match(page, /Daha fazla göster/);
  assert.doesNotMatch(page, /partnerBusApi\.trips\(/);
  const bookings = await read('app/partner/bus/bookings/page.tsx');
  assert.match(bookings, /partnerBusApi\.tripsByIds\(orgId, c\)/);
  assert.match(bookings, /partnerBusApi\.bookingPage\(organizationId, bookingQueryString\(p, /);
  assert.match(bookings, /Daha fazla göster/);
  const bus = await read('lib/bus.ts');
  assert.doesNotMatch(bus, /\n  trips: \(orgId: string\)/);
});

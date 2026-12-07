import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/hotel-filters.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const f = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const ids = list => list.map(x => x.id);
const offer = (totalAmount, mealPlan = 'ROOM_ONLY', cancellationPolicy = 'NON_REFUNDABLE') => ({ totalAmount, mealPlan, cancellationPolicy });
const h = (id, starRating, averageScore, reviewCount, extra = {}) => ({ id, starRating, averageScore, reviewCount, ...extra });

const dated = [
  h('a', 4, 4.5, 2, { cheapestOffer: offer(5000, 'BREAKFAST', 'FREE_CANCELLATION') }),
  h('b', 5, 4.5, 8, { cheapestOffer: offer(9000, 'ALL_INCLUSIVE') }),
  h('c', 3, null, 0, { cheapestOffer: offer(3000) }),
  h('d', 4, 3.0, 1, { cheapestOffer: offer(5000, 'HALF_BOARD', 'FREE_CANCELLATION') }),
  h('e', 5, 4.0, 3, { cheapestOffer: null }),
];
const landing = [
  h('x', 3, 4.2, 1, { fromPrice: { amount: 1500, currency: 'TRY' } }),
  h('y', 5, null, 0, { fromPrice: null }),
  h('z', 4, 4.8, 5, { fromPrice: { amount: 900, currency: 'TRY' } }),
];

test('price sort: dated stay total, ties keep order, no price last', () => {
  assert.deepEqual(ids(f.sortHotels(dated, 'price')), ['c', 'a', 'd', 'b', 'e']);
});

test('price sort on the landing list uses the from price, no price last', () => {
  assert.deepEqual(ids(f.sortHotels(landing, 'price')), ['z', 'x', 'y']);
});

test('rating sort: score desc, then review count desc, no reviews last', () => {
  assert.deepEqual(ids(f.sortHotels(dated, 'rating')), ['b', 'a', 'e', 'd', 'c']);
  assert.deepEqual(ids(f.sortHotels([h('n', 5, 5, 0), h('m', 3, 2, 1)], 'rating')), ['m', 'n']);
});

test('stars sort: stars desc, then price', () => {
  assert.deepEqual(ids(f.sortHotels(dated, 'stars')), ['b', 'e', 'a', 'd', 'c']);
});

test('sorting does not mutate the input', () => {
  const copy = [...dated];
  f.sortHotels(dated, 'stars');
  assert.deepEqual(ids(dated), ids(copy));
});

test('counts of each chip', () => {
  assert.deepEqual(f.hotelCounts(dated), { stars: { 3: 1, 4: 2, 5: 2 }, score4: 3, free: 2, breakfast: 3 });
  assert.deepEqual(f.hotelCounts(landing), { stars: { 3: 1, 4: 1, 5: 1 }, score4: 2, free: 0, breakfast: 0 });
});

test('filters combine; no star means all; free and breakfast follow the cheapest offer', () => {
  const base = f.DEFAULT_HOTEL_FILTERS;
  assert.deepEqual(ids(f.applyHotelFilters(dated, base)), ['c', 'a', 'd', 'b', 'e']);
  assert.deepEqual(ids(f.applyHotelFilters(dated, { ...base, stars: [4, 5] })), ['a', 'd', 'b', 'e']);
  assert.deepEqual(ids(f.applyHotelFilters(dated, { ...base, score4: true })), ['a', 'b', 'e']);
  assert.deepEqual(ids(f.applyHotelFilters(dated, { ...base, free: true })), ['a', 'd']);
  assert.deepEqual(ids(f.applyHotelFilters(dated, { ...base, breakfast: true, score4: true })), ['a', 'b']);
  assert.deepEqual(ids(f.applyHotelFilters(dated, { ...base, stars: [3], free: true })), []);
});

test('summary texts', () => {
  assert.equal(f.hotelSummaryText(9, 3), '9 otelden 3 tanesi gösteriliyor');
  assert.equal(f.hotelSummaryText(9, 0), 'Bu filtrelerle sonuç yok.');
  assert.equal(f.hotelSummaryText(0, 0), '0 otelden 0 tanesi gösteriliyor');
});

test('clearing keeps the sort', () => {
  const cleared = f.clearHotelFilters({ sort: 'rating', stars: [4], score4: true, free: true, breakfast: true });
  assert.deepEqual(cleared, { sort: 'rating', stars: [], score4: false, free: false, breakfast: false });
  assert.equal(f.hasHotelFilters(cleared), false);
});

test('URL round trip keeps the search keys and leaves defaults out', () => {
  const base = new URLSearchParams('city=Antalya&checkIn=2026-12-10&checkOut=2026-12-12');
  const all = { sort: 'stars', stars: [5, 3], score4: true, free: true, breakfast: true };
  const q = f.encodeHotelFilters(base, all);
  assert.equal(q.toString(), 'city=Antalya&checkIn=2026-12-10&checkOut=2026-12-12&sort=stars&stars=3&stars=5&score=4&free=1&breakfast=1');
  assert.deepEqual(f.decodeHotelFilters(q), { ...all, stars: [3, 5] });
  assert.equal(f.encodeHotelFilters(base, f.DEFAULT_HOTEL_FILTERS).toString(), base.toString());
});

test('old links and unknown values mean defaults', () => {
  assert.deepEqual(f.decodeHotelFilters(new URLSearchParams('city=Bodrum&minStars=4')), f.DEFAULT_HOTEL_FILTERS);
  assert.deepEqual(f.decodeHotelFilters(new URLSearchParams('sort=cheap&stars=2&stars=x&score=3&free=yes')), f.DEFAULT_HOTEL_FILTERS);
});

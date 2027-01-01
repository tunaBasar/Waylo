import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// D125 CAR-SEASON-PRICES-CONTRACT: partner season helpers, customer price lines (twin with the app) and the booking document.
async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const s = await load('../src/lib/car-seasons.ts');
const p = await load('../src/lib/car-price-lines.ts');
const doc = await load('../src/lib/booking-document.ts');
const tl = (v) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(v);
const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));

test('one price keeps today\'s line: no average, no lines', () => {
  const one = [{ days: 5, dailyRate: 1200, season: null }];
  assert.equal(p.hasSeasonLines(one), false);
  assert.equal(p.hasSeasonLines(null), false);
  assert.equal(p.carPriceLinesText(one, tl), null);
  assert.equal(p.carAverageText(1200, one, tl), null);
});

test('two prices: average and the lines from the server, never multiplied', () => {
  const two = [{ days: 3, dailyRate: 1200, season: null }, { days: 2, dailyRate: 1500, season: 'Yaz' }];
  assert.equal(p.carAverageText(1320, two, tl), 'günlük ortalama ₺1.320,00');
  assert.equal(p.carPriceLinesText(two, tl), '3 gün ₺1.200,00, 2 gün ₺1.500,00');
  assert.equal(p.lastDayRate(two, 1320), 1500);
  assert.equal(p.lastDayRate(null, 1320), 1320);
});

test('English through t(): the keys exist', () => {
  assert.deepEqual(en['{count} gün {price}'], { one: '{count} day {price}', other: '{count} days {price}' });
  assert.equal(en['günlük ortalama {price}'], 'daily average {price}');
  assert.equal(en['Günlük ortalama:'], 'Daily average:');
  assert.ok(en['{count} gün · Günlük ortalama {price}']);
  assert.ok(en['Günlük ortalama'] && en['Günlük fiyatlar']);
});

test('web and app keep the same price-lines helper', async () => {
  const web = await readFile(new URL('../src/lib/car-price-lines.ts', import.meta.url), 'utf8');
  const app = await readFile(new URL('../../mobile/src/features/cars/carPriceLines.ts', import.meta.url), 'utf8');
  assert.equal(web, app);
});

test('seasons split into running or coming and folded past ones', () => {
  const list = [
    { id: 'a', rateId: 'r', name: 'Yaz', validFrom: '2027-06-01', validTo: '2027-08-31', dailyRate: 1500 },
    { id: 'b', rateId: 'r', name: 'Kış', validFrom: '2026-12-01', validTo: '2026-12-31', dailyRate: 900 },
    { id: 'c', rateId: 'r', name: null, validFrom: '2026-12-20', validTo: '2027-01-01', dailyRate: 1100 },
  ];
  const { current, past } = s.splitSeasons(list, '2027-01-01');
  assert.deepEqual(current.map(x => x.id), ['c', 'a']); // ends today: still running
  assert.deepEqual(past.map(x => x.id), ['b']);
  assert.equal(s.seasonLabel(list[0]), 'Yaz, 01.06.2027 - 31.08.2027');
  assert.equal(s.seasonLabel(list[2]), '20.12.2026 - 01.01.2027');
});

test('season form: range, past end, price and name', () => {
  const ok = { name: 'Yaz', validFrom: '2027-06-01', validTo: '2027-08-31', dailyRate: '1.500,50' };
  assert.deepEqual(s.validateSeason(ok, '2027-01-01'), {});
  assert.equal(s.parseAmount('1.500,50'), 1500.5);
  assert.equal(s.parseAmount('1500'), 1500);
  assert.equal(s.parseAmount('abc'), null);
  for (const [raw, v] of [['1.500', 1500], ['12.500', 12500], ['1.250.000', 1250000], ['1.500,50', 1500.5], ['1500,5', 1500.5], ['1500.50', 1500.5], ['150.5', 150.5]]) {
    assert.equal(s.parseAmount(raw), v, raw);
  }
  for (const raw of ['1.50.0', '1,500.50', '15.00,5', '1,2,3']) assert.equal(s.parseAmount(raw), null, raw);
  assert.equal(s.validateSeason({ ...ok, dailyRate: '1.500' }, '2027-01-01').dailyRate, undefined);
  assert.equal(s.validateSeason({ ...ok, dailyRate: 'on bin' }, '2027-01-01').dailyRate, 'Fiyatı 1500 ya da 1500,50 gibi yazın.');
  assert.ok(s.validateSeason({ ...ok, validTo: '2027-05-01' }, '2027-01-01').validTo);
  assert.ok(s.validateSeason({ ...ok, validFrom: '2026-12-01', validTo: '2026-12-31' }, '2027-01-01').validTo);
  assert.equal(s.validateSeason({ ...ok, validFrom: '2026-12-01', validTo: '2027-01-01' }, '2027-01-01').validTo, undefined);
  assert.ok(s.validateSeason({ ...ok, dailyRate: '0' }, '2027-01-01').dailyRate);
  assert.ok(s.validateSeason({ ...ok, name: 'x'.repeat(61) }, '2027-01-01').name);
  assert.deepEqual(s.seasonBody({ ...ok, name: '  ' }), { name: null, validFrom: '2027-06-01', validTo: '2027-08-31', dailyRate: 1500.5 });
});

test('bulk form: percent bounds, scope body, preview flag', () => {
  const f = { scope: 'ALL', name: 'Yaz', validFrom: '2027-06-01', validTo: '2027-08-31', action: 'PERCENT', value: '25', rounding: 50 };
  assert.deepEqual(s.validateBulk(f, '2027-01-01'), {});
  assert.ok(s.validateBulk({ ...f, value: '-91' }, '2027-01-01').value);
  assert.ok(s.validateBulk({ ...f, value: '301' }, '2027-01-01').value);
  assert.ok(s.validateBulk({ ...f, action: 'PRICE', value: '0' }, '2027-01-01').value);
  assert.deepEqual(s.bulkBody(f, true), { allRates: true, branchId: null, name: 'Yaz', validFrom: '2027-06-01', validTo: '2027-08-31', action: 'PERCENT', value: 25, rounding: 50, preview: true });
  assert.equal(s.bulkBody({ ...f, scope: 'b1' }, false).branchId, 'b1');
  assert.equal(s.bulkBody({ ...f, scope: 'b1' }, false).allRates, null);
});

test('server errors in formal Turkish, overlap with the other season\'s dates', () => {
  assert.equal(s.seasonErrorText('SEASON_OVERLAP', 'Overlaps season Yaz 2027-06-01 to 2027-08-31'),
    'Bu tarihler "Yaz" sezonuyla (01.06.2027 - 31.08.2027) çakışıyor.');
  assert.equal(s.seasonErrorText('SEASON_OVERLAP', 'Overlaps season 2027-06-01 to 2027-08-31'),
    'Bu tarihler başka bir sezonla (01.06.2027 - 31.08.2027) çakışıyor.');
  assert.equal(s.seasonErrorText('SEASON_IN_PAST'), 'Bitiş tarihi geçmişte olamaz.');
  assert.equal(s.seasonErrorText('SEASON_LIMIT'), 'Bir fiyata en çok 60 sezon eklenebilir.');
  assert.equal(s.seasonErrorText('SOMETHING_ELSE'), null);
  const items = [
    { rateId: 'a', conflict: null, conflictingSeason: null },
    { rateId: 'b', conflict: 'OVERLAP', conflictingSeason: { name: 'Yaz', validFrom: '2027-06-01', validTo: '2027-06-30' } },
  ];
  assert.deepEqual(s.bulkSummary(items), { ok: 1, conflicts: 1 });
  assert.equal(s.bulkConflictText(items[1]), 'Çakışıyor: Yaz, 01.06.2027 - 30.06.2027');
});

test('booking document: average and lines only with more than one price', () => {
  const base = { id: 'o1', status: 'CONFIRMED', currency: 'TRY', totalAmount: 6600, createdAt: '2027-05-01T09:00:00Z' };
  const car = { id: 'c1', vertical: 'CAR', description: 'Fiat Egea (Ekonomi, Manuel), 5 gün', subtotal: 6600, currency: 'TRY', pickupAt: '2027-05-29T10:00:00', returnAt: '2027-06-03T10:00:00' };
  const two = doc.bookingDocumentBody({ ...base, items: [{ ...car, carPrice: { dailyRate: 1320, priceLines: [{ days: 3, dailyRate: 1200 }, { days: 2, dailyRate: 1500 }] } }] }, [], new Date('2027-05-01T10:00:00Z'));
  assert.match(two, /Günlük fiyatlar<\/th><td>3 gün ₺1\.200,00, 2 gün ₺1\.500,00</);
  assert.match(two, /Günlük ortalama<\/th><td>₺1\.320,00</);
  const one = doc.bookingDocumentBody({ ...base, items: [{ ...car, carPrice: { dailyRate: 1320, priceLines: [{ days: 5, dailyRate: 1320 }] } }] }, [], new Date('2027-05-01T10:00:00Z'));
  assert.doesNotMatch(one, /Günlük ortalama/);
  const none = doc.bookingDocumentBody({ ...base, items: [car] }, [], new Date('2027-05-01T10:00:00Z'));
  assert.doesNotMatch(none, /Günlük ortalama/);
});

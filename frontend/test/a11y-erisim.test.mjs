import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const src = await readFile(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}

const cal = await load('../src/components/calendar/calendar-utils.ts');
const names = await load('../src/lib/a11y-names.ts');
const attemptLib = await load('../src/lib/form-attempt.ts');
const TODAY = '2026-12-31';

test('travel: today to one year ahead unless bounds are given', () => {
  assert.deepEqual(cal.kindBounds('travel', TODAY), { min: '2026-12-31', max: '2027-12-31' });
  assert.deepEqual(cal.kindBounds('travel', TODAY, '2027-01-05'), { min: '2027-01-05', max: '2027-12-31' });
});

test('birth, past, expiry and filter windows', () => {
  assert.deepEqual(cal.kindBounds('birth', TODAY), { min: '1916-12-31', max: '2026-12-31' });
  assert.equal(cal.kindBounds('birth', TODAY, undefined, '2008-12-31').max, '2008-12-31');
  assert.deepEqual(cal.kindBounds('past', TODAY), { min: '1956-12-31', max: '2026-12-31' });
  assert.deepEqual(cal.kindBounds('expiry', TODAY), { min: '2026-12-31', max: '2046-12-31' });
  assert.deepEqual(cal.kindBounds('filter', TODAY), { min: '2023-12-31', max: '2028-12-31' });
  assert.deepEqual(cal.kindBounds(undefined, TODAY, 'a', 'b'), { min: 'a', max: 'b' });
});

test('29 February shifts to 28 February in a non leap year', () => {
  assert.equal(cal.shiftYears('2028-02-29', 1), '2029-02-28');
  assert.equal(cal.shiftYears('2028-02-29', 4), '2032-02-29');
});

test('year list shows only choosable years plus the year of the value', () => {
  const travel = cal.kindBounds('travel', TODAY);
  assert.deepEqual(cal.yearWindow(travel.min, travel.max, TODAY, '', 2026), [2026, 2027]);
  // the old default started 100 years back (1926): never again for a travel field
  assert.ok(!cal.yearWindow(travel.min, travel.max, TODAY, '', 2026).includes(1926));
  // a stored value outside the window stays selectable
  assert.deepEqual(cal.yearWindow(travel.min, travel.max, TODAY, '2025-06-01', 2026), [2025, 2026, 2027]);
  const birth = cal.kindBounds('birth', TODAY, undefined, '2008-12-31');
  const years = cal.yearWindow(birth.min, birth.max, TODAY, '', 2008);
  assert.equal(years[0], 1916);
  assert.equal(years[years.length - 1], 2008);
});

test('every failed submit raises the attempt counter, even with the same text', () => {
  let a = 0;
  a = attemptLib.nextAttempt(a, 'Geçerli bir T.C. kimlik numarası girin.');
  const first = a;
  a = attemptLib.nextAttempt(a, 'Geçerli bir T.C. kimlik numarası girin.');
  assert.equal(first, 1);
  assert.equal(a, 2);
  assert.equal(attemptLib.nextAttempt(a, ''), 2);
  assert.equal(attemptLib.nextAttempt(a, null), 2);
});

test('field name says the chosen value', () => {
  assert.equal(cal.dateFieldName('Giriş', '2027-01-20'), 'Giriş: 20 Ocak 2027');
  assert.equal(cal.dateFieldName('Giriş', ''), 'Giriş: seçilmedi');
  assert.equal(cal.dateFieldName('Çıkış', null), 'Çıkış: seçilmedi');
  // the shown text is part of the name (WCAG 2.5.3, axe label-content-name-mismatch)
  assert.equal(cal.dateFieldName('Gidiş', '2027-01-05', undefined, '05.01.2027'), 'Gidiş: 05.01.2027, 5 Ocak 2027');
  assert.equal(cal.dateFieldName('Doğum tarihi', null, undefined, 'gg.aa.yyyy'), 'Doğum tarihi: gg.aa.yyyy, seçilmedi');
});

test('repeated buttons start with the visible text and name the item', () => {
  assert.equal(names.selectRoomName('Standart oda', 'Oda kahvaltı', 2900, 'TRY'), 'Seç: Standart oda, Oda kahvaltı, ₺2.900');
  assert.equal(names.withItemName('Favorilere ekle', 'Grand Otel'), 'Favorilere ekle: Grand Otel');
  assert.equal(names.withItemName('Favorilere ekle', null), 'Favorilere ekle');
});

test('flight select name carries number, times and price', () => {
  const n = names.selectFlightName('PC1886', '2027-01-20T08:10:00', '2027-01-20T09:25:00', 1705, 'TRY');
  assert.match(n, /^Seç: PC1886, 08[.:]10 - 09[.:]25, ₺1\.705$/);
});

test('hotel card name has hotel, place, stars and price but never the photo credit', () => {
  const n = names.hotelCardName('Grand Otel', 'Antalya, Türkiye', 5, "₺3.150'den");
  assert.equal(n, "Grand Otel, Antalya, Türkiye, 5 yıldızlı, Gecelik ₺3.150'den");
  assert.ok(!/Fotoğraf/.test(n));
  assert.equal(names.hotelCardName('Otel', 'İzmir', null, null), 'Otel, İzmir');
  // from two rooms on the accessible name uses the label the card shows
  assert.equal(names.hotelCardName('Grand Otel', 'Antalya', 5, "₺9.000,00'den", '2 oda, gecelik'), "Grand Otel, Antalya, 5 yıldızlı, 2 oda, gecelik ₺9.000,00'den");
});

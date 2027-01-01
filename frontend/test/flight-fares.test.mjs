import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/flight-fares.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { cheapestDates, fareChips, stripPrice, stripStart } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const day = (date, minPrice) => ({ date, minPrice, currency: minPrice === null ? null : 'TRY', flights: minPrice === null ? 0 : 2 });

test('strip starts 3 days before the selected date but never before today', () => {
  assert.equal(stripStart('2026-12-10', '2026-11-29'), '2026-12-07');
  assert.equal(stripStart('2026-12-01', '2026-11-29'), '2026-11-29');
  assert.equal(stripStart('2026-11-29', '2026-11-29'), '2026-11-29');
  assert.equal(stripStart('2027-01-02', '2026-11-29'), '2026-12-30');
  assert.equal(stripStart('bad', '2026-11-29'), null);
});

test('price formatting is compact with dot thousands', () => {
  assert.equal(stripPrice(1250), '1.250');
  assert.equal(stripPrice(999.2), '1.000');
  assert.equal(stripPrice(450.01), '451');
  assert.equal(stripPrice(450), '450');
  assert.equal(stripPrice(1234567), '1.234.567');
});

test('cheapest mark needs two priced days and a unique minimum', () => {
  assert.equal(cheapestDates([day('2026-12-01', 900), day('2026-12-02', null)]).size, 0);
  assert.deepEqual([...cheapestDates([day('2026-12-01', 900), day('2026-12-02', 700), day('2026-12-03', 700), day('2026-12-04', null)])], []);
  assert.deepEqual([...cheapestDates([day('2026-12-01', 900), day('2026-12-02', 700), day('2026-12-03', 800), day('2026-12-04', null)])], ['2026-12-02']);
});

test('chips: Turkish texts, labels, selected and sold out day', () => {
  const chips = fareChips([day('2026-12-01', 1250), day('2026-12-02', null), day('2026-12-03', 1000)], '2026-12-01');
  assert.equal(chips[0].title, 'Sal 01.12');
  assert.equal(chips[0].priceText, '1.250 TL');
  assert.equal(chips[0].label, 'Salı 1 Aralık, en düşük 1.250 TL');
  assert.equal(chips[0].selected, true);
  assert.equal(chips[0].cheapest, false);
  assert.equal(chips[1].title, 'Çar 02.12');
  assert.equal(chips[1].priceText, 'Fiyat için seçin'); // persona i6: never "Uçuş yok", other airlines may fly
  assert.equal(chips[1].label, 'Çarşamba 2 Aralık, fiyat için seçin');
  assert.equal(chips[2].cheapest, true);
});

test('non TRY currency keeps its code; malformed entries are skipped', () => {
  const chips = fareChips([{ date: 'x', minPrice: 1, currency: 'EUR', flights: 1 }, { date: '2026-12-06', minPrice: 80, currency: 'EUR', flights: 1 }], '2026-12-06');
  assert.equal(chips.length, 1);
  assert.equal(chips[0].priceText, '80 EUR');
  assert.equal(chips[0].title, 'Paz 06.12');
});

test('bus chips use the custom empty word', () => {
  const chips = fareChips([{ date: '2026-12-01', minPrice: 450, currency: 'TRY', trips: 4 }, { date: '2026-12-02', minPrice: null, currency: null, trips: 0 }], '2026-12-01', 'Sefer yok');
  assert.equal(chips[0].label, 'Salı 1 Aralık, en düşük 450 TL');
  assert.equal(chips[1].priceText, 'Sefer yok');
  assert.equal(chips[1].label, 'Çarşamba 2 Aralık, sefer yok');
});
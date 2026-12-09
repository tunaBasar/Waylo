import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/no-bus.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const N = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('texts offer the other modes with Turkish letters', () => {
  assert.equal(N.NO_BUS_TEXT, 'Bu tarihte otobüs yok. Uçak ya da araç kiralama seçeneklerine bakın.');
  assert.match(N.NO_BUS_CITY_TEXT, /^Bu şehre otobüs seferi yok\./);
});

test('noBusLinks carries the route and date to the flight search', () => {
  const l = N.noBusLinks('Ankara', 'Antalya', '2026-12-20', 2);
  assert.equal(l.flights, '/flights?from=Ankara&to=Antalya&date=2026-12-20&adults=2');
  assert.equal(l.cars, '/vehicles');
  assert.equal(N.noBusLinks('İzmir', 'Antalya', '2026-12-20').flights, `/flights?from=${encodeURIComponent('İzmir')}&to=Antalya&date=2026-12-20`);
});

test('noBusOnDate is true only when the loaded strip has no priced trip on that date', () => {
  const days = [{ date: '2026-12-10', minPrice: 900 }, { date: '2026-12-11', minPrice: null }];
  assert.equal(N.noBusOnDate(days, '2026-12-10'), false);
  assert.equal(N.noBusOnDate(days, '2026-12-11'), true);
  assert.equal(N.noBusOnDate(days, '2026-12-30'), true);
  assert.equal(N.noBusOnDate(null, '2026-12-10'), false);
  assert.equal(N.noBusOnDate([], '2026-12-10'), false);
});

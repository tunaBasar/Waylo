import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/tax-rates.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const row = (type, rate, from, extra = {}) => ({ id: `${type}-${from}`, vertical: 'HOTEL', scopeOrgId: null, taxType: type, rate, validFrom: `${from}T00:00:00`, ...extra });
const ROWS = [
  row('KDV', 0.1, '2026-01-01'),
  row('KONAKLAMA_VERGISI', 0.01, '2026-05-01'),
  row('KONAKLAMA_VERGISI', 0.02, '2027-01-01'),
];
const NOW = new Date('2026-12-08T09:00:00Z');

test('current, next and history of a type', async () => {
  const { groupRows } = await load();
  const g = groupRows(ROWS, 'HOTEL', 'KONAKLAMA_VERGISI', NOW);
  assert.equal(g.current.rate, 0.01);
  assert.equal(g.next.rate, 0.02);
  assert.deepEqual(g.history.map(r => r.rate), [0.02, 0.01]);
  const none = groupRows(ROWS, 'FLIGHT', 'KDV', NOW);
  assert.equal(none.current, null);
  assert.equal(none.next, null);
});

test('banner for a change within 60 days, none outside', async () => {
  const { upcomingChanges } = await load();
  assert.deepEqual(upcomingChanges(ROWS, NOW), ["Konaklama vergisi 01.01.2027'de %1'den %2'ye geçiyor. Gerekirse bu satırı düzeltin."]);
  assert.deepEqual(upcomingChanges(ROWS, new Date('2026-09-01T09:00:00Z')), []);
});

test('turkish suffixes after numbers', async () => {
  const { trSuffix } = await load();
  assert.equal(trSuffix('2027', 'locative'), "'de");
  assert.equal(trSuffix('2026', 'locative'), "'da");
  assert.equal(trSuffix('1', 'ablative'), "'den");
  assert.equal(trSuffix('10', 'ablative'), "'dan");
  assert.equal(trSuffix('2', 'dative'), "'ye");
  assert.equal(trSuffix('3', 'ablative'), "'ten");
  assert.equal(trSuffix('6', 'dative'), "'ya");
});

test('percent input and display', async () => {
  const { parsePercent, pct } = await load();
  assert.equal(parsePercent('1'), 0.01);
  assert.equal(parsePercent('1,5'), 0.015);
  assert.equal(parsePercent('abc'), null);
  assert.equal(parsePercent('101'), null);
  assert.equal(pct(0.01), '%1');
  assert.equal(pct(0.105), '%10,5');
});

test('example split of 1.000,00 and the contract example', async () => {
  const { splitInclusive } = await load();
  const c = splitInclusive(11100, [{ type: 'KDV', rate: 0.1 }, { type: 'KONAKLAMA_VERGISI', rate: 0.01 }]);
  assert.deepEqual(c.lines.map(l => l.amount), [1000, 100]);
  assert.equal(c.base, 10000);
  const k = splitInclusive(1000, [{ type: 'KDV', rate: 0.1 }]);
  assert.equal(k.lines[0].amount, 90.91);
  assert.equal(k.base, 909.09);
});

test('order screen text only when lines exist', async () => {
  const { taxLinesText } = await load();
  assert.equal(taxLinesText([{ type: 'KDV', amount: 1000 }, { type: 'KONAKLAMA_VERGISI', amount: 100 }]), 'KDV 1.000,00 TL · Konaklama vergisi 100,00 TL');
  assert.equal(taxLinesText([]), '');
  assert.equal(taxLinesText(null), '');
});

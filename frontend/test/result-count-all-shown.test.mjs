import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const load = async (p) => {
  const src = await readFile(new URL(p, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
};

// y5: "2 seferden 2 tanesi gösteriliyor" when all are shown; now "2 sefer", hotels and cars the same
test('all results shown: just the count', async () => {
  const r = await load('../src/lib/result-filters.ts');
  assert.equal(r.summaryText('bus', 2, 2), '2 sefer');
  assert.equal(r.summaryText('flight', 3, 3), '3 uçuş');
  assert.equal(r.summaryText('bus', 5, 2), '5 seferden 2 tanesi gösteriliyor');
  const h = await load('../src/lib/hotel-filters.ts');
  assert.equal(h.hotelSummaryText(4, 4), '4 otel');
  const c = await load('../src/lib/car-filters.ts');
  assert.equal(c.carSummaryText(6, 6), '6 araç');
  assert.equal(c.carSummaryText(6, 2), '6 araçtan 2 tanesi gösteriliyor');
});

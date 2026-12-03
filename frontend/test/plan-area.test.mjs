import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/plan-area.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('fallbackPlace returns the province only when it differs from the city', () => {
  assert.equal(m.fallbackPlace('Kas', 'Antalya'), 'Antalya');
  assert.equal(m.fallbackPlace('Izmir', 'İzmir'), null);
  assert.equal(m.fallbackPlace('ANTALYA', 'Antalya'), null);
  assert.equal(m.fallbackPlace('Kas', null), null);
  assert.equal(m.fallbackPlace('Kas', '  '), null);
});

test('note texts are Turkish', () => {
  assert.equal(m.airportFallbackNote('Çeşme', 'İzmir'), 'Cesme için Izmir havalimanları gösteriliyor.');
  assert.equal(m.terminalFallbackNote('Kaş', 'Antalya'), 'Kas için Antalya otogarları gösteriliyor.');
});

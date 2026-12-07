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

test('airportDecision follows city, nearest list, province, nothing', () => {
  const a = [{ iataCode: 'ADB' }, { iataCode: 'BJV' }];
  const p = [{ iataCode: 'AYT' }];
  assert.deepEqual(m.airportDecision('Bodrum', [a[1]], a, 'Muğla', p), { list: [a[1]], note: null });
  const n = m.airportDecision('Kuşadası', [], a, 'Aydın', p);
  assert.deepEqual(n.list.map(x => x.iataCode), ['ADB', 'BJV']);
  assert.equal(n.note, 'Kuşadası için en yakın havalimanları gösteriliyor.');
  assert.equal(m.airportDecision('Kaş', [], [], 'Antalya', p).note, 'Kas için Antalya havalimanları gösteriliyor.');
  assert.deepEqual(m.airportDecision('Abant', [], [], 'Bolu', []), { list: [], note: null });
  assert.deepEqual(m.airportDecision('Atlantis', [], [], null, []), { list: [], note: null });
});

test('airportByCode picks the exact code', () => {
  const a = [{ iataCode: 'AYT' }, { iataCode: 'ADB' }];
  assert.equal(m.airportByCode(a, 'adb'), a[1]);
  assert.equal(m.airportByCode(a, 'BJV'), null);
});

test('note texts are Turkish', () => {
  assert.equal(m.airportFallbackNote('Çeşme', 'İzmir'), 'Cesme için Izmir havalimanları gösteriliyor.');
  assert.equal(m.terminalFallbackNote('Kaş', 'Antalya'), 'Kas için Antalya otogarları gösteriliyor.');
});

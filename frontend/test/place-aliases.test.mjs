import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// places.ts without its api import, then place-aliases.ts with a fake api and the places helpers inlined
const places = (await readFile(new URL('../src/lib/places.ts', import.meta.url), 'utf8')).replace(/^import .*$/m, '');
const aliases = (await readFile(new URL('../src/lib/place-aliases.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, '').replace(/export const flightPlaceFetcher[\s\S]*$/, '');
const js = s => ts.transpileModule(s, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const src = js(places.replace(/export const fetch[\s\S]*$/, '')) + '\nconst api = { get: async () => ({ data: globalThis.__hits }) };\n' + js(aliases);
const m = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);

test('region rows first, a city without a terminal (Köln) is dropped', async () => {
  globalThis.__hits = [{ alias: 'Kapadokya', cities: ['Nevşehir', 'Köln'], airports: [] }];
  const bus = async q => (q === 'Nevşehir' || q === 'Kapadokya' ? [m.cityOption('Nevşehir')] : []);
  const rows = await m.withAliases(bus)('Kapadokya');
  assert.deepEqual(rows.map(r => r.label), ['Kapadokya (Nevşehir)']);
  assert.equal(m.pickExact('Kapadokya', rows)?.value, 'Nevşehir');
});

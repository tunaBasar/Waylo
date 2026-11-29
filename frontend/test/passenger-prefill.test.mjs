import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(name) {
  const source = await readFile(new URL(`../src/lib/${name}.ts`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const { passengerPrefill, fillIfEmpty, shownValue } = await load('passenger-prefill');
const { countryLabel, cityCountryLine } = await load('country');

test('passengerPrefill: only for a known session with a name', () => {
  assert.deepEqual(passengerPrefill({ firstName: ' Ada ', lastName: 'Lovelace' }, false), { firstName: 'Ada', lastName: 'Lovelace' });
  assert.equal(passengerPrefill({ firstName: 'Ada', lastName: 'L' }, true), null);
  assert.equal(passengerPrefill(null, false), null);
  assert.equal(passengerPrefill({ firstName: ' ', lastName: '' }, false), null);
});

test('fillIfEmpty keeps typed text', () => {
  assert.equal(fillIfEmpty('', 'Ada'), 'Ada');
  assert.equal(fillIfEmpty('  ', 'Ada'), 'Ada');
  assert.equal(fillIfEmpty('Bora', 'Ada'), 'Bora');
});

test('shownValue: prefill only while never edited', () => {
  assert.equal(shownValue(null, 'Ada'), 'Ada');
  assert.equal(shownValue('', 'Ada'), '');
  assert.equal(shownValue('Bo', 'Ada'), 'Bo');
});

test('countryLabel: Turkey variants become Turkiye, others unchanged', () => {
  for (const v of ['Turkey', 'TR', 'Türkiye', 'Turkiye', ' turkey ']) assert.equal(countryLabel(v), 'Turkiye');
  assert.equal(countryLabel('Germany'), 'Germany');
  assert.equal(countryLabel(null), '');
  assert.equal(countryLabel(undefined), '');
});

test('cityCountryLine skips empty parts', () => {
  assert.equal(cityCountryLine('Antalya', 'Turkey'), 'Antalya, Turkiye');
  assert.equal(cityCountryLine('Antalya', ''), 'Antalya');
  assert.equal(cityCountryLine(undefined, 'TR'), 'Turkiye');
});

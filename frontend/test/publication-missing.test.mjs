import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/publication-missing.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('publicationMissing reads body.details.missing in server order and drops unknown codes', () => {
  assert.deepEqual(m.publicationMissing({ error: 'HOTEL_INCOMPLETE', details: { missing: ['RATE_PLAN', 'ROOM_TYPE', 'WHATEVER'] } }), ['RATE_PLAN', 'ROOM_TYPE']);
  assert.deepEqual(m.publicationMissing({ details: { missing: ['INVENTORY'] } }), ['INVENTORY']);
});

test('publicationMissing is empty for bodies without a list', () => {
  for (const b of [null, undefined, {}, { details: null }, { details: { missing: 'ROOM_TYPE' } }]) assert.deepEqual(m.publicationMissing(b), []);
});

test('every code the server sends has a Turkish text', () => {
  for (const k of ['ROOM_TYPE', 'RATE_PLAN', 'INVENTORY']) assert.match(m.MISSING_LABEL[k], /ekleyin|girin/);
  assert.match(m.HOTEL_INCOMPLETE_MESSAGE, /eksik/);
});

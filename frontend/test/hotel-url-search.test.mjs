import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function mod() {
  const source = await readFile(new URL('../src/lib/hotel-url-search.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const defaults = { checkIn: '2026-12-11', checkOut: '2026-12-12' };

test('city without dates searches with the default stay', async () => {
  const { urlSearchTarget } = await mod();
  assert.deepEqual(urlSearchTarget('Antalya', null, defaults), {
    city: 'Antalya',
    query: { checkIn: '2026-12-11', checkOut: '2026-12-12', rooms: 1, adults: 1, childrenAges: [] },
  });
});

test('city with dates keeps the parsed stay', async () => {
  const { urlSearchTarget } = await mod();
  const parsed = { checkIn: '2027-01-01', checkOut: '2027-01-04', rooms: 2, adults: 3, childrenAges: [5] };
  assert.deepEqual(urlSearchTarget(' Antalya ', parsed, defaults), { city: 'Antalya', query: parsed });
});

test('no or blank city runs no search', async () => {
  const { urlSearchTarget } = await mod();
  assert.equal(urlSearchTarget(null, null, defaults), null);
  assert.equal(urlSearchTarget('  ', { checkIn: 'a', checkOut: 'b', rooms: 1, adults: 1, childrenAges: [] }, defaults), null);
});

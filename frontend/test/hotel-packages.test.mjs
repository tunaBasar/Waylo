import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/hotel-packages.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('only packages of this hotel are kept, in list order', async () => {
  const { packagesForHotel } = await load();
  const items = [{ id: 'a', hotel: { id: 'h1' } }, { id: 'b', hotel: { id: 'h2' } }, { id: 'c', hotel: { id: 'h1' } }];
  assert.deepEqual(packagesForHotel(items, 'h1').map(p => p.id), ['a', 'c']);
  assert.deepEqual(packagesForHotel(items, 'h9'), []);
});

test('missing list or hotel id gives an empty list', async () => {
  const { packagesForHotel, HOTEL_PACKAGES_TITLE, HOTEL_PACKAGES_SIZE } = await load();
  assert.deepEqual(packagesForHotel(null, 'h1'), []);
  assert.deepEqual(packagesForHotel([{ id: 'a', hotel: { id: 'h1' } }], ''), []);
  assert.equal(HOTEL_PACKAGES_TITLE, 'Bu otelle hazır paketler');
  assert.equal(HOTEL_PACKAGES_SIZE, 50);
});

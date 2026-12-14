import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function mod() {
  const source = await readFile(new URL('../src/lib/hotel-media.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const photo = (id, sortOrder, extra = {}) => ({
  id, sortOrder, scanStatus: 'CLEAN', reviewStatus: 'APPROVED', caption: null, rightsNote: null, ...extra,
});

test('hotel cover: first approved clean photo in display order', async () => {
  const { pickHotelCover } = await mod();
  const items = [
    photo('a', 0, { reviewStatus: 'PENDING' }),
    photo('b', 3),
    photo('c', 1, { scanStatus: 'PENDING' }),
    photo('d', 2),
    photo('e', 1, { deletedAt: '2026-12-01T00:00:00Z' }),
  ];
  assert.equal(pickHotelCover(items).id, 'd');
});

test('hotel cover: no approved photo gives null (plain teal band, no stock photo)', async () => {
  const { pickHotelCover } = await mod();
  assert.equal(pickHotelCover([]), null);
  assert.equal(pickHotelCover([photo('a', 0, { reviewStatus: 'REJECTED' })]), null);
});

test('hotel cover: the credit line comes from creditText of the rights note', async () => {
  const { creditText } = await mod();
  assert.equal(creditText(' Ayşe Kaya '), 'Fotoğraf: Ayşe Kaya');
  assert.equal(creditText(null), null);
});

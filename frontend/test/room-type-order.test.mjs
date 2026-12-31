import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/room-type-order.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('the same rooms in any server order give the same cards', async () => {
  const { sortRoomTypes } = await load();
  const rooms = [
    { id: 'c', name: 'Standart', createdAt: '2026-12-02' },
    { id: 'a', name: 'Çatı katı', createdAt: '2026-12-01' },
    { id: 'b', name: 'Standart', createdAt: '2026-12-01' },
    { id: 'd', name: 'Deniz manzaralı', createdAt: null },
  ];
  const want = ['a', 'd', 'b', 'c'];
  assert.deepEqual(sortRoomTypes(rooms).map(r => r.id), want);
  assert.deepEqual(sortRoomTypes([...rooms].reverse()).map(r => r.id), want);
});

test('calendar and automation sort the room types they load', async () => {
  for (const p of ['automation', 'calendar']) {
    const src = await readFile(new URL(`../src/app/partner/${p}/page.tsx`, import.meta.url), 'utf8');
    assert.match(src, /const types = sortRoomTypes\(/, p);
  }
});

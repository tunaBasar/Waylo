import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

// One rule for every document and tour rejection: at least 5 characters (the tour service's own limit).
test('document and tour rejection dialogs ask for at least 5 characters', async () => {
  for (const p of ['hotel-documents', 'car-documents', 'bus-documents', 'tours']) {
    const src = await readFile(new URL(`../src/app/admin/${p}/page.tsx`, import.meta.url), 'utf8');
    const mins = [...src.matchAll(/<ReasonDialog[\s\S]*?min=\{(\d+)\}/g)].map(m => Number(m[1]));
    assert.ok(mins.length > 0, p);
    assert.deepEqual([...new Set(mins)], [5], p);
  }
  assert.ok((await readdir(new URL('../src/app/admin/', import.meta.url))).includes('tours'));
});

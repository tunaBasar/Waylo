import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = p => readFile(new URL(`../src/app/admin/${p}/page.tsx`, import.meta.url), 'utf8');
const PAGES = ['hotel-documents', 'car-documents', 'bus-documents', 'tours'];

test('all four document reviews warn about a tax number used by other businesses', async () => {
  for (const p of PAGES) assert.match(await read(p), /<NumberUsageNote number=\{\w+\.documentNumber\}/, p);
});

test('all four document reviews can take back an approval', async () => {
  for (const p of PAGES) assert.match(await read(p), /Onayı geri al/, p);
});

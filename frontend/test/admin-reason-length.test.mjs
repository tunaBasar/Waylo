import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// One rule for every document and tour rejection: at least 5 characters, from REJECT_REASON_MIN as the ReasonDialog
// default (admin-reason-min.test.mjs covers the other admin dialogs).
test('document and tour rejection dialogs ask for at least 5 characters', async () => {
  const dialogs = await readFile(new URL('../src/components/admin/ReviewDialogs.tsx', import.meta.url), 'utf8');
  assert.match(dialogs, /min = REJECT_REASON_MIN/);
  const review = await readFile(new URL('../src/lib/admin-review.ts', import.meta.url), 'utf8');
  assert.match(review, /export const REJECT_REASON_MIN = 5;/);
  for (const p of ['hotel-documents', 'car-documents', 'bus-documents', 'tours']) {
    const src = await readFile(new URL(`../src/app/admin/${p}/page.tsx`, import.meta.url), 'utf8');
    assert.match(src, /<ReasonDialog/, p);
    const mins = [...src.matchAll(/<ReasonDialog[^/]*?min=\{(\d+)\}/g)].map(m => Number(m[1]));
    assert.ok(mins.every(m => m === 5), p);
  }
});

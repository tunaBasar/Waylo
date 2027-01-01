import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = p => readFile(new URL(`../src/${p}`, import.meta.url), 'utf8');

// w1-operasyon 01.01.2027: 1 character for car and bus documents, 5 for agency documents, tours and publications
test('every admin reason dialog uses the one smallest length REJECT_REASON_MIN', async () => {
  assert.match(await read('components/admin/ReviewDialogs.tsx'), /min = REJECT_REASON_MIN/);
  for (const f of ['bus-documents', 'car-documents', 'hotel-documents', 'driver-licences', 'organizations', 'tours']) {
    const src = await read(`app/admin/${f}/page.tsx`);
    assert.doesNotMatch(src, /^\s*min=\{\d\}\s*$/m, f);
    assert.doesNotMatch(src, /<ReasonDialog[^>]*min=\{\d\}/, f);
  }
  for (const f of ['page.tsx', 'MediaReview.tsx', 'RequestPhotos.tsx']) {
    assert.match(await read(`app/admin/hotel-publications/${f}`), /const MIN_REASON = REJECT_REASON_MIN;/, f);
  }
  const profiles = await read('components/admin/PayoutProfilesReview.tsx');
  assert.doesNotMatch(profiles, /reason\.trim\(\)\.length [<>]=? 3/);
});

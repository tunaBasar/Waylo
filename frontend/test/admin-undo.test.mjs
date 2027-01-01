import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');

// A way back from a wrong approval where the server allows it (TourService.reject: PENDING_REVIEW or PUBLISHED)
test('published tours are listed and can be taken off sale with a reason', async () => {
  const page = await read('../src/app/admin/tours/page.tsx');
  assert.match(page, /adminTourApi\.list\('PUBLISHED'\)/);
  assert.match(page, /<Section title="Yayındaki turlar"/);
  assert.match(page, /open\.status === 'PUBLISHED' \? 'Satıştan kaldır' : 'Geri gönder'/);
  const svc = await read('../../package-booking-service/src/main/java/com/waylo/packagebookingservice/tour/TourService.java');
  assert.match(svc, /t\.status != Tour\.Status\.PENDING_REVIEW && t\.status != Tour\.Status\.PUBLISHED/);
});

test('document pages keep their take-back of an approval', async () => {
  for (const f of ['hotel-documents', 'car-documents', 'bus-documents', 'driver-licences']) {
    assert.match(await read(`../src/app/admin/${f}/page.tsx`), /Onayı geri al/, f);
  }
  assert.match(await read('../src/app/admin/tours/page.tsx'), /Onayı geri al/);
});

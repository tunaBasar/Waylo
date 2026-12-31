import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Persona findings on Turkish wording (feedback 2027-01-01, items 7 and 8).
const read = p => readFile(new URL(p, import.meta.url), 'utf8');

test('car branches empty state says what the branch is needed for', async () => {
  const src = await read('../src/app/partner/car/branches/page.tsx');
  assert.match(src, /Araç ekleyebilmek için önce bir şube tanımlayın\./);
  assert.doesNotMatch(src, /alıp-basabilmek/);
});

test('free cancellation sentences say "öncesine kadar", never "kalaya kadar"', async () => {
  for (const p of ['../src/app/partner/rate-plans/page.tsx', '../src/lib/cancellation.ts', '../src/locales/en.json',
    '../../mobile/src/features/format.ts', '../../mobile/src/locales/en.json']) {
    assert.doesNotMatch(await read(p), /kalaya kadar/, p);
  }
  assert.match(await read('../src/app/partner/rate-plans/page.tsx'), /`Girişten \$\{x\} gün öncesine kadar ücretsiz iptal`/);
  for (const p of ['../src/locales/en.json', '../../mobile/src/locales/en.json']) {
    const en = JSON.parse(await read(p));
    assert.equal(en['Başlangıçtan {count} saat öncesine kadar ücretsiz iptal']?.other, 'Free cancellation up to {count} hours before the start', p);
  }
});

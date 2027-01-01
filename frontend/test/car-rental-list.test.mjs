import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = p => readFile(new URL(`../src/${p}`, import.meta.url), 'utf8');

// hog 01.01.2027: the car rental list asks one page of one phase; StaffHome keeps the full list endpoint (batched licences)
test('Kiralamalar: one phase page from the server, tab numbers from the server, filters in the URL, Daha fazla göster', async () => {
  const page = await read('app/partner/car/rentals/page.tsx');
  assert.match(page, /partnerCarApi\.rentalPage\(organizationId, filterKey\)/);
  assert.match(page, /setCounts\(rentalsRes\.data\?\.counts \?\? \{\}\)/);
  assert.match(page, /const phase = raw && PHASES\.includes\(raw\) \? raw : 'TO_PICK_UP'/);
  assert.match(page, /Daha fazla göster/);
  assert.doesNotMatch(page, /partnerCarApi\.rentals\(/);
  assert.doesNotMatch(page, /carReturnApi\.states\(/);
  assert.doesNotMatch(page, /^export function/m);
  assert.match(await read('lib/partner-car.ts'), /\/rentals\/page\?\$\{query\}/);
  assert.match(await read('components/partner/StaffHome.tsx'), /partnerCarApi\.rentalPage\(org, `phase=\$\{phase\}/); // s2-3: open tabs only
});

import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

// PartnerShell's unsaved guard steps back in history when the flag goes false; a page that raises the flag and then
// navigates in code must do it through runAfterGuardBack, or the back undoes the navigation (tour stayed on /new).
async function files(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = new URL(e.name + (e.isDirectory() ? '/' : ''), dir);
    if (e.isDirectory()) out.push(...await files(p));
    else if (e.name.endsWith('.tsx')) out.push(p);
  }
  return out;
}

test('every guard user that navigates in code waits for the guard', async () => {
  const raisers = [];
  const bad = [];
  for (const root of ['../src/app/', '../src/components/']) {
    for (const f of await files(new URL(root, import.meta.url))) {
      const src = await readFile(f, 'utf8');
      // raising the flag: true or a computed value, not only the reset to false
      if (!/setHasUnsavedChanges\((?!false\))/.test(src)) continue;
      const name = f.pathname.replace(/.*\/src\//, '');
      raisers.push(name);
      if (/router\.(replace|push)\(/.test(src) && !/runAfterGuardBack\(/.test(src)) bad.push(name);
    }
  }
  assert.deepEqual(raisers.sort(), [
    'app/partner/calendar/page.tsx',
    'app/partner/car/vehicles/page.tsx',
    'components/partner/car-rates/CarRatesScreen.tsx', // D125: the rates page moved here, it never navigates in code
    'components/tours/TourEditor.tsx',
  ], 'a new guard user: check its navigation and add it here');
  assert.deepEqual(bad, []);
});

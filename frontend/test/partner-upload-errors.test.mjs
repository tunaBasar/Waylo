import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// A rejected upload (400 INVALID_TAX_NUMBER) must be read in the form, not only in a toast that is gone in seconds.
const read = p => readFile(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('car and bus upload forms keep the server error in the form', async () => {
  for (const p of ['app/partner/car/documents/page.tsx', 'app/partner/bus/documents/page.tsx']) {
    const src = await read(p);
    const form = src.slice(src.indexOf('function UploadForm'), src.indexOf('</form>'));
    assert.match(form, /catch \(err\) \{\s*setError\(/, p);
    assert.match(form, /\{error && <p role="alert"/, p);
    assert.doesNotMatch(form, /toast\.error/, p);
  }
});

test('hotel and agency tiles show what the upload throws', async () => {
  const tile = await read('components/partner/DocumentUploadTile.tsx');
  assert.match(tile, /setError\(err instanceof Error \? err\.message/);
  assert.match(tile, /\{error && <p role="alert"/);
  for (const p of ['app/partner/documents/page.tsx', 'app/partner/tour/documents/page.tsx']) {
    assert.match(await read(p), /<DocumentUploadTile/, p);
  }
});

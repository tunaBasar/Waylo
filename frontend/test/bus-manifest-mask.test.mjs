import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('bus passenger list masks the identity number on screen, Göster opens one row, print keeps it full', async () => {
  const page = await readFile(new URL('../src/app/partner/bus/manifest/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /maskNumber\(r\.identityNumber\)/);
  assert.match(page, /'Göster'/);
  assert.match(page, /hidden print:inline">\{r\.identityNumber\}/);
});

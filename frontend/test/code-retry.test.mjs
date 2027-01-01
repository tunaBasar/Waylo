import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const src = f => readFile(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('D144 5: a wrong code empties the boxes and focuses the first, on all three code screens', async () => {
  const input = await src('components/CodeInput.tsx');
  assert.match(input, /clearOn/);
  assert.match(input, /refs\.current\[0\]\?\.focus\(\)/);
  for (const f of ['app/verify/page.tsx', 'app/reset-password/page.tsx', 'app/(customer)/settings/page.tsx']) {
    assert.match(await src(f), /<CodeInput[^>]*clearOn=/, f);
  }
});

test('D144 5: the live region is emptied on a change of page and after a while', async () => {
  const a11y = await src('lib/a11y.ts');
  assert.match(a11y, /ANNOUNCE_CLEAR_MS = \d+/);
  assert.match(a11y, /clearAnnouncements\(\);[^\n]*\n\s*return focusHeadingSoon\(\)/);
});

test('D144 5: after an e-mail change the sign-in page gets the new address; the role line is only for admins', async () => {
  assert.match(await src('app/(customer)/settings/page.tsx'), /&email=\$\{encodeURIComponent\(pendingEmail\)\}/);
  assert.match(await src('app/login/page.tsx'), /get\('email'\)/);
  assert.match(await src('app/(customer)/profile/page.tsx'), /profile\.role === 'ADMIN'/);
});

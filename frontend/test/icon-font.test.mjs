import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import { usedIconNames } from '../scripts/icons-used.mjs';

// HIZ 01.01.2027: the customer site loads a subset of Material Symbols (45 KB) instead of the whole font (4 MB, blocking).
// A new icon name in src/ must be in the subset, otherwise it would show as its ligature word.
const listUrl = new URL('../src/fonts/material-symbols-used.txt', import.meta.url);

test('every Material Symbols name used in src/ is in the subset (run scripts/icons-used.mjs and scripts/icon-subset.py)', async () => {
  const inFont = new Set((await readFile(listUrl, 'utf8')).split('\n').filter(Boolean));
  const missing = usedIconNames().filter(n => !inFont.has(n));
  assert.deepEqual(missing, []);
});

test('names that only the font knows (not index.d.ts) count too: expand_more, business, free_breakfast', () => {
  const used = new Set(usedIconNames());
  for (const n of ['expand_more', 'business', 'free_breakfast']) assert.ok(used.has(n), n);
});

test('the subset stays small and the full icon font is not loaded again', async () => {
  const s = await stat(new URL('../src/fonts/material-symbols-subset.woff2', import.meta.url));
  assert.ok(s.size < 120 * 1024, `subset is ${s.size} bytes`);
  const css = await readFile(new URL('../src/app/globals.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /@import\s+["']material-symbols/);
});

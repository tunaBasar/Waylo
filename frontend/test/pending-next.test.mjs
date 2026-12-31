import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/pending-next.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

function memory() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, v),
    removeItem: k => void map.delete(k),
  };
}

const HOUR = 60 * 60 * 1000;

test('safePath accepts local paths only', async () => {
  const { safePath } = await load();
  assert.equal(safePath('/flights?id=1'), '/flights?id=1');
  assert.equal(safePath('//evil.com'), null);
  assert.equal(safePath('https://evil.com'), null);
  assert.equal(safePath('/a\\b'), null);
  assert.equal(safePath(null), null);
});

test('save then read returns the path', async () => {
  const { savePendingNext, readPendingNext } = await load();
  const s = memory();
  savePendingNext('/hotels/5?x=1', 1000, s);
  assert.equal(readPendingNext(1000 + HOUR, s), '/hotels/5?x=1');
});

test('unsafe next is not saved', async () => {
  const { savePendingNext, readPendingNext } = await load();
  const s = memory();
  savePendingNext('//evil.com', 1000, s);
  assert.equal(readPendingNext(1000, s), null);
});

test('a newer save overwrites the older one', async () => {
  const { savePendingNext, readPendingNext } = await load();
  const s = memory();
  savePendingNext('/a', 1000, s);
  savePendingNext('/b', 2000, s);
  assert.equal(readPendingNext(3000, s), '/b');
});

test('expires after 24 hours and is removed', async () => {
  const { savePendingNext, readPendingNext, PENDING_NEXT_KEY } = await load();
  const s = memory();
  savePendingNext('/a', 0, s);
  assert.equal(readPendingNext(24 * HOUR - 1, s), '/a');
  assert.equal(readPendingNext(24 * HOUR, s), null);
  assert.equal(s.getItem(PENDING_NEXT_KEY), null);
});

test('clear removes the entry', async () => {
  const { savePendingNext, readPendingNext, clearPendingNext } = await load();
  const s = memory();
  savePendingNext('/a', 0, s);
  clearPendingNext(s);
  assert.equal(readPendingNext(1, s), null);
});

test('broken or unsafe stored values read as null', async () => {
  const { readPendingNext, PENDING_NEXT_KEY } = await load();
  const s = memory();
  s.setItem(PENDING_NEXT_KEY, 'not json');
  assert.equal(readPendingNext(1, s), null);
  s.setItem(PENDING_NEXT_KEY, JSON.stringify({ path: '//evil.com', savedAt: 0 }));
  assert.equal(readPendingNext(1, s), null);
  assert.equal(readPendingNext(1, null), null);
});

test('safePath refuses control characters that a browser would drop (open redirect, sweep 01.01.2027)', async () => {
  const m = await load();
  for (const bad of ['/\t/example.org', '/\n/example.org', '/\r/example.org', '//example.org', '/\\example.org', '/a\u007fb']) {
    assert.equal(m.safePath(bad), null, JSON.stringify(bad));
  }
  assert.equal(m.safePath('/hotels?city=Bodrum'), '/hotels?city=Bodrum');
});

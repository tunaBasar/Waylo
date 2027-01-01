import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Crash pages (01.01.2027: the cart crashed and showed Next's English "This page couldn't load").
async function load() {
  const source = await readFile(new URL('../src/lib/error-page.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('the error code is short, stable and prefers the server digest', async () => {
  const { errorCode } = await load();
  const a = errorCode(new Error('boom'), '/cart');
  assert.match(a, /^W-[0-9A-F]{8}$/);
  assert.equal(errorCode(new Error('boom'), '/cart'), a);
  assert.notEqual(errorCode(new Error('boom'), '/orders'), a);
  assert.equal(errorCode({ digest: 'abc', message: 'x' }, '/a'), errorCode({ digest: 'abc', message: 'y' }, '/b'));
});

test('no promise about payments where one may be running', async () => {
  const { mayHaveRunningPayment } = await load();
  for (const p of ['/cart', '/orders', '/orders?created=1', '/quotes/q1', '/flights/offer', '/bus', '/vehicles', '/turlar/t1', '/plan/car'])
    assert.equal(mayHaveRunningPayment(p), true, p);
  for (const p of ['/', '/hotels', '/hotels/h1', '/turlar', '/yardim', '/favourites']) assert.equal(mayHaveRunningPayment(p), false, p);
});

test('every surface has its error page, the root crash has a Turkish and English page, the app a boundary', async () => {
  for (const f of ['app/error.tsx', 'app/(customer)/error.tsx', 'app/partner/error.tsx', 'app/admin/error.tsx', 'app/global-error.tsx'])
    await access(new URL(`../src/${f}`, import.meta.url));
  const g = await readFile(new URL('../src/app/global-error.tsx', import.meta.url), 'utf8');
  assert.match(g, /Bu sayfa açılamadı\./);
  assert.match(g, /Tekrar dene/);
  assert.doesNotMatch(g, /couldn.t load/);
  const layout = await readFile(new URL('../../mobile/src/app/_layout.tsx', import.meta.url), 'utf8');
  assert.match(layout, /export \{ ErrorScreen as ErrorBoundary \}/);
  const root = await readFile(new URL('../src/app/layout.tsx', import.meta.url), 'utf8');
  assert.match(root, /<noscript>/);
});

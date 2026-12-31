import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/after-unsaved-guard.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

function fakeWindow(state) {
  const fns = new Set();
  return {
    history: { state },
    addEventListener: (_t, fn) => fns.add(fn),
    removeEventListener: (_t, fn) => fns.delete(fn),
    pop() { for (const f of [...fns]) f(); },
    get listeners() { return fns.size; },
  };
}

test('without the guard entry the navigation runs at once', async () => {
  const { runAfterGuardBack } = await load();
  let went = 0;
  runAfterGuardBack(fakeWindow(null), () => went++);
  assert.equal(went, 1);
});

test('on the guard entry the navigation waits for its history.back (tour stayed on /new)', async () => {
  const { runAfterGuardBack } = await load();
  const win = fakeWindow({ wayloGuard: true });
  let went = 0;
  runAfterGuardBack(win, () => went++);
  assert.equal(went, 0);
  win.pop();
  assert.equal(went, 1);
  assert.equal(win.listeners, 0);
  win.pop();
  assert.equal(went, 1);
});

test('unmounting before the back cancels the navigation', async () => {
  const { runAfterGuardBack } = await load();
  const win = fakeWindow({ wayloGuard: true });
  let went = 0;
  runAfterGuardBack(win, () => went++)();
  win.pop();
  assert.equal(went, 0);
});

test('the tour editor reloads a draft saved on /new by its own id and moves after the guard', async () => {
  const src = await readFile(new URL('../src/components/tours/TourEditor.tsx', import.meta.url), 'utf8');
  assert.match(src, /partnerTourApi\.get\(organizationId, id\)/);
  assert.match(src, /runAfterGuardBack\(window, \(\) => router\.replace\(`\/partner\/tour\/\$\{savedNewId\}`\)\)/);
  assert.doesNotMatch(src, /if \(!tour\) router\.replace/);
});

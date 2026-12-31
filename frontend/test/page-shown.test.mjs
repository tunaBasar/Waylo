import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// lib/page-shown: the back-forward cache half of usePageShown (the Activity half is e2e/32-back-navigation).
async function load() {
  const source = await readFile(new URL('../src/lib/page-shown.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('watchPageRestore runs only for a page restored from the back-forward cache, and stops after unsubscribe', async () => {
  const { watchPageRestore } = await load();
  const target = new EventTarget();
  let runs = 0;
  const off = watchPageRestore(target, () => { runs += 1; });
  const pageshow = persisted => Object.assign(new Event('pageshow'), { persisted });
  target.dispatchEvent(pageshow(false)); // a normal first load: the mount effect already ran the reset
  assert.equal(runs, 0);
  target.dispatchEvent(pageshow(true));
  assert.equal(runs, 1);
  off();
  target.dispatchEvent(pageshow(true));
  assert.equal(runs, 1);
});

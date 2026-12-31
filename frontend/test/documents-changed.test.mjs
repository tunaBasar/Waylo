import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/documents-changed.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('an announced upload reaches the band until it unsubscribes', async () => {
  const { notifyDocumentsChanged, onDocumentsChanged } = await load();
  const t = new EventTarget();
  let n = 0;
  const off = onDocumentsChanged(() => n++, t);
  notifyDocumentsChanged(t);
  notifyDocumentsChanged(t);
  off();
  notifyDocumentsChanged(t);
  assert.equal(n, 2);
});

test('car and bus bands reload on the event, the upload pages announce it', async () => {
  const read = p => readFile(new URL(`../src/${p}`, import.meta.url), 'utf8');
  const shell = await read('app/partner/PartnerShell.tsx');
  assert.equal(shell.match(/onDocumentsChanged\(\(\) => setVersion/g)?.length, 2);
  assert.equal(shell.match(/\}, \[organizationId, version\]\);/g)?.length, 2);
  for (const p of ['app/partner/car/documents/page.tsx', 'app/partner/bus/documents/page.tsx']) {
    assert.match(await read(p), /if \(saved\) \{[^}]*notifyDocumentsChanged\(\);/, p);
  }
});

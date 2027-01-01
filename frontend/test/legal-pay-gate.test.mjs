import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/legal-pay-gate.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('pay press with the box unticked says why and stops; ticked goes on', async () => {
  const { legalGate, legalBoxId, focusLegalBox } = await load();
  let missing = 0;
  assert.equal(legalGate(false, () => { missing += 1; }), false);
  assert.equal(missing, 1);
  assert.equal(legalGate(true, () => { missing += 1; }), true);
  assert.equal(missing, 1);
  assert.equal(legalBoxId('o1'), 'legal-accept-o1');
  assert.equal(legalBoxId('o1', 's2'), 'legal-accept-s2');
  // focus: the checkbox of the order (or the share) gets it
  let focused = null;
  globalThis.document = { getElementById: (id) => ({ focus: () => { focused = id; } }) };
  focusLegalBox('o1', 's2');
  delete globalThis.document;
  assert.equal(focused, 'legal-accept-s2');
});

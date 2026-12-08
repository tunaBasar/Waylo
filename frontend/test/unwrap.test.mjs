import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/unwrap.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('unwrapBody reads the envelope and the bare body (pricing-service sends bare bodies)', async () => {
  const { unwrapBody } = await load();
  assert.deepEqual(unwrapBody({ success: true, data: [{ id: 1 }], message: null }), [{ id: 1 }]);
  assert.deepEqual(unwrapBody([{ id: 1 }]), [{ id: 1 }]);
  assert.deepEqual(unwrapBody({ netAmount: 90, discountLines: [], taxAmount: null }), { netAmount: 90, discountLines: [], taxAmount: null });
  assert.equal(unwrapBody({ success: true, data: null }), null);
  assert.equal(unwrapBody(undefined), undefined);
  // a body that merely has a "data" field but no success flag is not an envelope
  assert.deepEqual(unwrapBody({ data: 1, other: 2 }), { data: 1, other: 2 });
});

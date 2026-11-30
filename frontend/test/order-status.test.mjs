import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/order-status.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('known order statuses map to Turkish labels', () => {
  assert.equal(m.orderStatusText('PENDING'), 'Odeme bekleniyor');
  assert.equal(m.orderStatusText('CONFIRMED'), 'Onaylandi');
  assert.equal(m.orderStatusText('CANCELLED'), 'Iptal edildi');
  assert.equal(m.orderStatusText('EXPIRED'), 'Suresi doldu');
});

test('unknown order status falls back to the raw status', () => {
  assert.equal(m.orderStatusText('REFUNDED'), 'REFUNDED');
  assert.equal(m.orderStatusText(''), '');
});

test('label map exposes exactly the known statuses', () => {
  assert.deepEqual(Object.keys(m.ORDER_STATUS_TEXT).sort(), ['CANCELLED', 'CONFIRMED', 'EXPIRED', 'PENDING']);
});

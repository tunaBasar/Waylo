import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/order-balance.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('order balance after a partial cancel: paid, refunded, remaining to the kuruş', async () => {
  const { orderBalance, orderBalanceText } = await load();
  assert.equal(orderBalance({ totalAmount: 28757.75, items: [{ cancelOutcome: null }] }), null);
  assert.equal(orderBalance({ totalAmount: 100, items: [{ cancelOutcome: 'OPEN_TICKET', refundAmount: 50 }] }), null);
  const b = orderBalance({ totalAmount: 28757.75, items: [{ cancelOutcome: 'REFUND', refundAmount: 13800 }, { cancelOutcome: 'REFUND', refundAmount: 0.1 }, {}] });
  assert.deepEqual(b, { paid: 28757.75, refunded: 13800.1, remaining: 14957.65 });
  assert.equal(orderBalanceText(b, v => v.toFixed(2)), 'Ödenen: 28757.75 · İade edilen: 13800.10 · Kalan: 14957.65');
});

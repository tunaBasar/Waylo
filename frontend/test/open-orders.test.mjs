import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// open-orders.ts has no imports, so it compiles standalone; the app copy must be byte-identical.
const source = await readFile(new URL('../src/lib/open-orders.ts', import.meta.url), 'utf8');
const app = await readFile(new URL('../../mobile/src/features/orders/openOrders.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('too many open orders: the text carries the limit, other errors give null', () => {
  assert.equal(m.openOrdersText('TOO_MANY_OPEN_ORDERS', { max: 5 }),
    'Ödeme bekleyen 5 siparişiniz var. Yeni sipariş için birini ödeyin ya da iptal edin.');
  assert.equal(m.openOrdersText('TOO_MANY_OPEN_ORDERS', { max: 3 }).startsWith('Ödeme bekleyen 3 '), true);
  assert.equal(m.openOrdersText('TOO_MANY_OPEN_ORDERS', null).startsWith('Ödeme bekleyen 5 '), true);
  assert.equal(m.openOrdersText('LOYALTY_STEP', { max: 5 }), null);
  assert.equal(m.openOrdersText(null, null), null);
  assert.equal(m.OPEN_ORDERS_LINK_TEXT, 'Seyahatlerime git');
});

test('web and app copies are identical', () => {
  assert.equal(app, source);
});

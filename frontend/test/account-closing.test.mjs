import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

test('D144 1: the closing lists what is open in plain words', async () => {
  const source = await readFile(new URL('../src/lib/account-closing.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  const o = { orderId: 'x', code: '7b573d2b', status: 'CONFIRMED', totalAmount: 3100, currency: 'TRY', startsAt: '2027-01-19T21:00:00Z', items: ['Kaleiçi Yat Limanı Pansiyon'] };
  assert.equal(m.openOrderLine(o), 'Kaleiçi Yat Limanı Pansiyon, 20.01.2027 · #7b573d2b');
  assert.equal(m.pointsLostText(1250), '1.250 puanınız hesabınızla birlikte kaybolur.');
  assert.equal(m.pointsLostText(0), null);
  assert.equal(m.isOpenBusiness({ blocking: true, paidFuture: [o], unpaid: [], splits: [] }), true);
  assert.equal(m.isOpenBusiness({ message: 'x' }), false);
});

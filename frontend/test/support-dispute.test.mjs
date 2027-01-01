import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// D134: the car return dispute case file.
async function mod() {
  const source = await readFile(new URL('../src/lib/support-dispute.ts', import.meta.url), 'utf8');
  const stripped = source
    .replace(/import \{ api \} from '\.\/api';\n?/, 'const api = {};\n')
    .replace(/import \{ OBJECTION_TOPIC \} from '\.\/car-return';\n?/, "const OBJECTION_TOPIC = 'Araç iadesi ve hasar';\n")
    .replace(/import type [^\n]*\n/g, '');
  const { outputText } = ts.transpileModule(stripped, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('dispute: the objection topic on an order is a dispute, the same subject without an order is not', async () => {
  const { isDispute } = await mod();
  assert.equal(isDispute({ subject: 'Araç iadesi ve hasar', orderId: 'o1' }), true);
  assert.equal(isDispute({ subject: 'Araç iadesi ve hasar', orderId: null }), false);
  assert.equal(isDispute({ subject: 'Geç kaldı', orderId: 'o1' }), false);
});

test('dispute: the disputed car is the case item, else the only car of the order', async () => {
  const { disputedCar } = await mod();
  const a = { orderItemId: 'i1', rentalId: 'r1' };
  const b = { orderItemId: 'i2', rentalId: 'r2' };
  assert.equal(disputedCar([a, b], 'i2').rentalId, 'r2');
  assert.equal(disputedCar([a, b], 'x'), null);
  assert.equal(disputedCar([a], null).rentalId, 'r1');
  assert.equal(disputedCar([a, b], null), null);
});

test('dispute: outcome form needs an outcome, a reason and for "Uzlaşıldı" an amount', async () => {
  const { outcomeErrors, outcomeBody, outcomeLabel, OUTCOME_ORDER } = await mod();
  assert.deepEqual(OUTCOME_ORDER.map(o => outcomeLabel(o)), ['Müşteri haklı', 'Firma haklı', 'Uzlaşıldı']);
  assert.deepEqual(Object.keys(outcomeErrors({ outcome: '', amount: '', reason: '' })).sort(), ['outcome', 'reason']);
  assert.ok(outcomeErrors({ outcome: 'SETTLED', amount: '', reason: 'Yarı yarıya' }).amount);
  assert.ok(outcomeErrors({ outcome: 'SETTLED', amount: '7a', reason: 'Yarı yarıya' }).amount);
  assert.deepEqual(outcomeErrors({ outcome: 'SETTLED', amount: '750,50', reason: 'Yarı yarıya' }), {});
  assert.deepEqual(outcomeErrors({ outcome: 'CUSTOMER_RIGHT', amount: '', reason: 'Fotoğraflar hasar göstermiyor' }), {});
  assert.deepEqual(outcomeBody({ outcome: 'SETTLED', amount: ' 750,50 ', reason: ' Yarı ' }),
    { outcome: 'SETTLED', amount: 750.5, currency: 'TRY', reason: 'Yarı' });
  assert.deepEqual(outcomeBody({ outcome: 'COMPANY_RIGHT', amount: '', reason: 'Hasar açık' }),
    { outcome: 'COMPANY_RIGHT', amount: null, currency: null, reason: 'Hasar açık' });
});

test('dispute: web and app say the same outcome sentence', async () => {
  const { OUTCOME_NOTICE } = await mod();
  const app = await readFile(new URL('../../mobile/src/features/support/api.ts', import.meta.url), 'utf8');
  assert.ok(app.includes(`export const OUTCOME_NOTICE = '${OUTCOME_NOTICE}';`));
  assert.match(OUTCOME_NOTICE, /Waylo para hareketi yapmaz/);
});

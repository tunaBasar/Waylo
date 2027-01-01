import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/support-order-now.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

// y5: the customer cancelled the hotel at 05:17, the support answer at 05:19 said it stays valid
const hotel = { id: 'h', vertical: 'HOTEL', description: 'Ova Butik Otel', cancelOutcome: 'REFUND', cancelledBy: 'CUSTOMER', cancelledAt: '2027-01-01T02:17:00Z' };

test('the line names who cancelled and when (Istanbul time)', () => {
  assert.equal(m.itemNowLine(hotel), "Otel 05:17'de müşteri tarafından iptal edildi: Ova Butik Otel");
  assert.equal(m.itemNowLine({ ...hotel, cancelOutcome: null }), 'Otel geçerli: Ova Butik Otel');
  assert.equal(m.itemNowLine({ ...hotel, vertical: 'BUS', cancelledBy: 'SELLER', cancelledAt: '2027-01-01T02:14:00Z' }),
    "Otobüs bileti 05:14'te firma tarafından iptal edildi: Ova Butik Otel");
  assert.equal(m.itemNowLine({ ...hotel, cancelledAt: null, cancelledBy: null }), 'Otel iptal edildi: Ova Butik Otel');
});

test('locative endings', () => {
  assert.equal(m.clockLocative('05:30'), "'da");
  assert.equal(m.clockLocative('12:00'), "'de");
  assert.equal(m.clockLocative('10:40'), "'ta");
  assert.equal(m.clockLocative('09:06'), "'da");
});

test('a change of an item outcome changes the signature', () => {
  const before = { id: 'o', status: 'CONFIRMED', items: [{ ...hotel, cancelOutcome: null }] };
  const after = { id: 'o', status: 'CONFIRMED', items: [hotel] };
  assert.notEqual(m.orderSignature(before), m.orderSignature(after));
  assert.equal(m.orderSignature(after), m.orderSignature({ ...after }));
});

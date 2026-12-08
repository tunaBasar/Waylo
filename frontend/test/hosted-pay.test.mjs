import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = (await readFile(new URL('../src/lib/hosted-pay.ts', import.meta.url), 'utf8')).replace("import { api } from './api';", 'const api = {};');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('result state comes from the intent status, not from a hint', () => {
  assert.equal(m.resultKind({ intentStatus: 'AUTHORIZED' }), 'success');
  assert.equal(m.resultKind({ intentStatus: 'REQUIRES_PAYMENT', orderStatus: 'CONFIRMED' }), 'success');
  assert.equal(m.resultKind({ intentStatus: 'PROCESSING' }), 'processing');
  assert.equal(m.resultKind({ intentStatus: 'FAILED', failureCode: 'CARD_DECLINED' }), 'failed');
  assert.equal(m.resultKind({ intentStatus: 'FAILED', failureCode: 'ORDER_EXPIRED_REFUNDED' }), 'expired');
  assert.equal(m.resultKind({ intentStatus: 'REQUIRES_PAYMENT' }), 'pending');
  assert.equal(m.resultKind({}), 'pending');
});

test('failed text carries the reason once and always ends with the retry hint', () => {
  assert.equal(m.failedText('Kartınız reddedildi.'), 'Ödeme tamamlanamadı: Kartınız reddedildi. Tekrar deneyebilirsiniz.');
  assert.equal(m.failedText(null), 'Ödeme tamamlanamadı. Tekrar deneyebilirsiniz.');
});

test('error texts follow the contract', () => {
  assert.equal(m.hostedErrorText({ code: 'BILLING_INFO_REQUIRED' }), 'Ödeme için fatura bilgileriniz gerekiyor.');
  assert.equal(m.hostedErrorText({ code: 'PROVIDER_UNAVAILABLE' }), 'Ödeme sağlayıcısına şu an ulaşılamıyor, birkaç dakika sonra tekrar deneyin.');
  assert.equal(m.hostedErrorText({ code: 'SUPPLIER_NOT_PAYABLE' }), 'Bu ürünün satıcısı ödeme almaya henüz hazır değil.');
  assert.equal(m.hostedErrorText({ code: 'CARD_ERROR', message: 'Kart limiti yetersiz' }), 'Kart limiti yetersiz');
});

test('billing: missing fields from the 422 body and validation', () => {
  const err = { status: 422, code: 'BILLING_INFO_REQUIRED', body: { details: { missing: ['address', 'city'] } } };
  assert.equal(m.isBillingRequired(err), true);
  assert.deepEqual(m.missingBillingFields(err), ['address', 'city']);
  assert.deepEqual(m.missingBillingFields({ body: null }), ['phone', 'address', 'city']);
  assert.equal(m.normalizeGsm('0532 111 22 33'), '+905321112233');
  assert.equal(m.normalizeGsm('+90 (532) 111-22-33'), '+905321112233');
  assert.equal(m.normalizeGsm('0212 111 22 33'), null);
  const bad = m.validateBilling({ phone: '123', address: 'abc', city: '' });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['address', 'city', 'phone']);
  const ok = m.validateBilling({ phone: '5321112233', address: ' Atatürk Cad. No 1 ', city: ' İstanbul ' });
  assert.deepEqual(ok.errors, {});
  assert.deepEqual(ok.values, { phone: '+905321112233', address: 'Atatürk Cad. No 1', city: 'İstanbul' });
  assert.deepEqual(m.validateBilling({ phone: 'x', address: 'Atatürk Cad. No 1', city: 'Ankara' }, ['address', 'city']).errors, {});
});

test('return URL order id is accepted only in a safe shape', () => {
  assert.equal(m.orderIdFromQuery('3f2c9a1e-5b7d-4c11-9a52-0d6f1c2b7e90'), '3f2c9a1e-5b7d-4c11-9a52-0d6f1c2b7e90');
  assert.equal(m.orderIdFromQuery('../x'), null);
  assert.equal(m.orderIdFromQuery(null), null);
});

test('status request: the intent of the return query wins, else the order payment', () => {
  const id = '3f2c9a1e-5b7d-4c11-9a52-0d6f1c2b7e90';
  assert.equal(m.statusPath(id, null), `/api/payments/intents/${id}`);
  assert.equal(m.statusPath(id, 'abcdef12-aaaa'), `/api/payments/intents/${id}`);
  assert.equal(m.statusPath(null, id), `/api/payments/orders/${id}`);
  assert.equal(m.statusPath('../x', id), `/api/payments/orders/${id}`);
  assert.equal(m.statusPath(null, null), null);
});

test('snapshot reads both the order payment and the intent endpoint', () => {
  assert.deepEqual(m.snapshotOf({ intent: { status: 'FAILED', failureCode: 'X', failureMessage: 'Kart reddedildi' } }), { intentStatus: 'FAILED', failureCode: 'X', failureMessage: 'Kart reddedildi' });
  assert.deepEqual(m.snapshotOf({ id: 'i1', status: 'AUTHORIZED' }), { intentStatus: 'AUTHORIZED', failureCode: undefined, failureMessage: undefined });
  assert.equal(m.snapshotOf({ intent: null }).intentStatus, undefined);
});

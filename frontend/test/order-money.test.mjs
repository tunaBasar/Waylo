import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(file, replace = s => s) {
  const source = replace(await readFile(new URL(`../src/lib/${file}`, import.meta.url), 'utf8'));
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const m = await load('order-money.ts');
const admin = await load('admin.ts', s => s.replace("import { api } from './api';", 'const api = {};'));

test('reconcile warning only for the currency row whose flag is false (PERSONA-FIXES 10.1)', () => {
  assert.deepEqual(admin.reconcileWarnings([{ currency: 'TRY', reconciles: true }]), []);
  // the old page read a top level flag that does not exist: no row, no warning
  assert.deepEqual(admin.reconcileWarnings(undefined), []);
  assert.deepEqual(admin.reconcileWarnings([{ currency: 'TRY', reconciles: true }, { currency: 'EUR', reconciles: false }]),
    ['Mutabakat tutmuyor (EUR), kayıtları kontrol edin.']);
});

test('lookup path takes the code or the full id', () => {
  assert.equal(m.orderMoneyPath(' #8d6fb3f9 '), '/api/admin/ledger/orders/8d6fb3f9');
  assert.equal(m.orderMoneyPath('8d6fb3f9-1111-4222-8333-444455556666'), '/api/admin/ledger/orders/8d6fb3f9-1111-4222-8333-444455556666');
  assert.equal(m.orderParam('?order=8d6fb3f9-1111-4222-8333-444455556666'), '8d6fb3f9-1111-4222-8333-444455556666');
  assert.equal(m.orderParam(''), '');
});

test('balance text and kuruş difference (PERSONA-FIXES 10.3)', () => {
  assert.equal(m.balanceText({ balanced: true, difference: 0 }), 'Tutarlar birbirini tutuyor');
  assert.equal(m.balanceText({ balanced: false, difference: '0.01' }), 'Tutarlar tutmuyor: fark 1 kuruş.');
  assert.equal(m.balanceText({ balanced: false, difference: -12.5 }), 'Tutarlar tutmuyor: fark -1.250 kuruş.');
});

test('Turkish ledger accounts, payer code, total lines', () => {
  assert.equal(m.accountLabel('PLATFORM_SERVICE_FEE'), 'Hizmet bedeli');
  assert.equal(m.accountLabel('CUSTOMER_FUNDS_HELD'), 'Emanetteki müşteri parası');
  assert.equal(m.accountLabel('NEW_ONE'), 'NEW_ONE');
  assert.equal(m.payerLabel('6059f2b2-aaaa-bbbb-cccc-dddddddddddd'), 'Müşteri #6059f2b2');
  const lines = m.totalLines({ collected: '15150.00', refunded: 0, commission: '288.00', withholding: 0, supplierShare: '3312.00',
    serviceFee: 0, stillHeld: '11550.00', openTicket: 0, supplierSettlement: 0, platformDiscount: 0 });
  assert.deepEqual(lines.map(l => l.label), ['Tahsil edilen', 'Waylo komisyonu', 'İşletme hakedişi', 'Hâlâ emanette']);
  assert.equal(lines[0].amount, 15150);
});

test('12.16 ledger descriptions are Turkish, unknown ones keep the raw text as a title', () => {
  assert.deepEqual(m.ledgerDescription('capture into escrow'), { text: 'Ödeme emanete alındı' });
  assert.deepEqual(m.ledgerDescription('refund to customer (cancellation)'), { text: 'Müşteriye iade (iptal)' });
  assert.deepEqual(m.ledgerDescription('something new'), { text: 'Diğer hareket', title: 'something new' });
  assert.deepEqual(m.ledgerDescription(null), { text: '-' });
  for (const text of Object.values(m.LEDGER_DESCRIPTION_LABEL)) assert.doesNotMatch(text, /escrow|capture|release|refund to/i);
});

test('D145 follow-up: paid shares of an open split are their own line "Bölüşmede bekleyen"', async () => {
  const src = await readFile(new URL('../src/lib/order-money.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  const lines = m.totalLines({ collected: '6660.00', refunded: 0, commission: 0, withholding: 0, supplierShare: 0, serviceFee: 0, stillHeld: 0,
    openTicket: 0, supplierSettlement: 0, platformDiscount: 0, splitPending: '6660.00' });
  assert.deepEqual(lines.map(l => l.label), ['Tahsil edilen', 'Bölüşmede bekleyen']);
});

test('w2: deleted payer, Turkish settlement and split texts', () => {
  assert.equal(m.payerLabel('66e0dd8e-1111', {}, true), 'Silinmiş müşteri (#66e0dd8e)');
  assert.equal(m.payerLabel('66e0dd8e-1111', {}), 'Müşteri #66e0dd8e');
  assert.equal(m.payerLabel('66e0dd8e-1111', { '66e0dd8e-1111': 'Ayşe Kaya' }, true), 'Ayşe Kaya');
  assert.match(m.SETTLEMENT_LABEL.CANCEL_NO_REFUND, /iade yok/);
  assert.equal(m.shareStatusText('INVITED'), 'davet edildi, ödemedi');
  assert.equal(m.shareStatusText('PAID'), 'ödedi');
  assert.equal(m.splitStatusText('OPEN'), 'açık');
});

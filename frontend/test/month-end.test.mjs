import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/month-end.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('D136: opening plus movements is the closing to the kuruş', async () => {
  const m = await load();
  const row = { opening: 1070.01, released: 2140.02, ledgerDebits: 0, adjustments: -100, reservedForPayout: 0, closing: 3110.03 };
  assert.equal(m.closingOf(row), 3110.03);
  assert.equal(m.rowAddsUp(row), true);
  assert.equal(m.rowAddsUp({ ...row, closing: 3110.04 }), false);
  assert.equal(m.tl(-100), '-100,00 TL');
  assert.equal(m.tl(84427.22), '84.427,22 TL');
});

test('D136: who waits for money says what is missing and how many of the 7 business days are gone', async () => {
  const m = await load();
  assert.equal(m.daysText({ businessDaysGone: 9, late: true }), '9 / 7 iş günü, gecikti');
  assert.deepEqual(m.waitingBlockers({ bankAccountStatus: null, payoutProfileStatus: 'ACTIVE', openRequestStatus: null }),
    ['Banka hesabı: Banka hesabı yok', 'Firma ödeme talep etmedi']);
  assert.deepEqual(m.waitingBlockers({ bankAccountStatus: 'VERIFIED', payoutProfileStatus: 'ACTIVE', openRequestStatus: 'REQUESTED' }), []);
  assert.equal(m.payoutTypeText('ADJUSTMENT_DEBIT'), 'Borç (düzeltme)');
  assert.equal(m.dayText('2026-11-20'), '20.11.2026');
  assert.equal(m.monthEndDetailPath('2026-12', 'o1'), '/api/admin/month-end/detail?month=2026-12&organizationId=o1');
});

async function loadLib(name) {
  const source = await readFile(new URL(`../src/lib/${name}.ts`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${name}`);
}

test('D136 3 and 6: taxes inside an item, readable ledger words, why an item is still in escrow', async () => {
  const m = await loadLib('order-money');
  const fmt = v => v.toFixed(2);
  assert.equal(m.itemTaxLine({ vertical: 'HOTEL', charged: 9300, withholdingBase: 8378.38 }, fmt), 'KDV ve konaklama vergisi 921.62, vergisiz matrah 8378.38');
  assert.equal(m.itemTaxLine({ vertical: 'CAR', charged: 1200.01, withholdingBase: 1000.01 }, fmt), 'KDV 200.00, vergisiz matrah 1000.01');
  assert.equal(m.itemTaxLine({ vertical: 'CAR', charged: 1200, withholdingBase: null }, fmt), null);
  assert.equal(m.LEDGER_DESCRIPTION_LABEL['ticket payout'], 'Bilet bedeli tedarikçiye ödendi');
  assert.match(m.heldReason('HOTEL'), /giriş yapınca/);
  assert.match(m.MONEY_FORMULA_TEXT, /brüt/);
});

test('D136 4: every kind of reconciliation finding in Turkish with what to do, the author of the last note', async () => {
  const r = await loadLib('reconciliation');
  const hosted = r.reconciliationExplain('MANUAL_REVIEW', 'hosted payment mismatch: conversationId');
  assert.match(hosted.what, /işlem numarası/);
  assert.match(hosted.todo, /not yazıp kapatın/);
  assert.match(r.reconciliationExplain('ESCROW_REPAIRED', 'order confirmed but escrow and ledger were missing, booked as confirm would have').what, /emanet ve hesap kayıtları eksikti/);
  assert.match(r.reconciliationExplain('MANUAL_REVIEW', 'order is CANCELLED, needs a person').what, /"iptal edildi"/);
  assert.match(r.reconciliationExplain('PROVIDER_CANCELLED', 'order is EXPIRED, provider payment cancelled').what, /"süresi doldu"/);
  assert.match(r.reconciliationExplain('MANUAL_REVIEW', 'split order confirmed but captured shares do not cover the order total, needs a person').what, /payla/);
  assert.equal(r.lastNoteAuthor([{ id: '1', authorName: 'okan@waylo.example', note: 'bakıldı', closes: true, createdAt: '' }]), 'okan@waylo.example');
  assert.equal(r.lastNoteAuthor([]), null);
});

test('D136: the running month row turns red with both amounts when it differs from what the company sees', async () => {
  const m = await load();
  assert.equal(m.partnerMismatchText({ balanced: false, closing: 900, partnerBalance: 0, currency: 'TRY' }),
    'Tutmuyor: dökümde 900,00 TL, firmanın Kazançlar ekranında 0,00 TL.');
  assert.equal(m.partnerMismatchText({ balanced: true, closing: 1, partnerBalance: 1, currency: 'TRY' }), null);
  assert.equal(m.partnerMismatchText({ balanced: null, closing: 1, partnerBalance: null, currency: 'TRY' }), null);
});

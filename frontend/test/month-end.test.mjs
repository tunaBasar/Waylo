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

test('D136 (Okan 01.01.2027): each row says why it differs from a plain sale, and sales - commission - withholding = released', async () => {
  const m = await load();
  const base = { currency: 'TRY', cancelledSales: 0, airlineSettled: 0, wayloDiscount: 0, providerTransferred: 0, ledgerDebits: 0 };
  assert.deepEqual(m.rowNotes(base), []);
  assert.match(m.rowNotes({ ...base, cancelledSales: 500 })[0], /açık bilete çevrilen satış 500,00 TL: firmaya ödenmez/);
  assert.match(m.rowNotes({ ...base, airlineSettled: 328812.3 })[0], /havayoluna ödenir, firmanın geliri değil/);
  assert.match(m.rowNotes({ ...base, wayloDiscount: 50 })[0], /Waylo indirimi 50,00 TL/);
  const fleet = m.rowNotes({ ...base, providerTransferred: 2318.33, ledgerDebits: 2318.33 });
  assert.equal(fleet.length, 1);
  assert.match(fleet[0], /iyzico\) 2\.318,33 TL tutarı firmaya doğrudan aktardı/);
  assert.match(m.rowNotes({ ...base, ledgerDebits: 100 })[0], /Serbest kaldıktan sonra iade 100,00 TL/);
  assert.equal(m.salesAddUp({ sales: 1000, commission: 80, withholding: 8.33, released: 911.67 }), true);
  assert.equal(m.salesAddUp({ sales: 1500, commission: 120, withholding: 12.5, released: 911.67 }), false);
  assert.equal(m.reasonText('CANCEL_OPEN_TICKET'), 'iptal, açık bilete çevrildi: firmaya ödenmez');
});

test('D136 4: Turkish month names, the Excel button, longest wait first', async () => {
  const m = await load();
  assert.equal(m.monthName('2026-12'), 'Aralık 2026');
  assert.deepEqual(m.monthChoices('2027-01', 3), ['2027-01', '2026-12', '2026-11']);
  assert.equal(m.CSV_BUTTON_TEXT, 'Excel dökümü (CSV)');
  const list = [{ id: 'a', businessDaysGone: 7, releasedOpen: 19769 }, { id: 'b', businessDaysGone: 35, releasedOpen: 5040 }, { id: 'c', businessDaysGone: 35, releasedOpen: 14940 }];
  assert.deepEqual(m.byLongestWait(list).map(w => w.id), ['c', 'b', 'a']);
});

test('D136 4: the downloaded file read back sums to what the page shows', async () => {
  const m = await load();
  const csv = '\uFEFFAy;Unvan;Satış;Komisyon;Stopaj;Serbest kalan hakediş;Kapanış\r\n2026-12;A;1000,00;80,00;8,33;911,67;911,67\r\n2026-12;B;2600,00;260,00;21,67;2318,33;0,00\r\n';
  const { header, rows } = m.parseStatementCsv(csv);
  assert.equal(header[0], 'Ay');
  for (const r of rows) {
    const k = v => Math.round(m.csvNumber(v) * 100);
    assert.equal(k(r['Satış']) - k(r['Komisyon']) - k(r['Stopaj']), k(r['Serbest kalan hakediş']));
  }
  assert.equal(rows.reduce((a, r) => a + Math.round(m.csvNumber(r['Kapanış']) * 100), 0) / 100, 911.67);
});

test('D136 5: the employee is named, not e-mailed; D136 6: a missing company is said, not its id', async () => {
  const src = await readFile(new URL('../src/lib/reconciliation.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  const r = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  const notes = [{ id: '1', authorId: 'u1', authorName: 'okan@waylo.example', note: 'bakıldı', closes: true, createdAt: '' }];
  assert.equal(r.lastNoteAuthor(notes, { u1: 'Okan Demir' }), 'Okan Demir');
  assert.equal(r.lastNoteAuthor(notes), 'okan@waylo.example');
  assert.deepEqual(r.noteAuthorIds([...notes, ...notes]), ['u1']);
  const o = await readFile(new URL('../src/lib/org-names.ts', import.meta.url), 'utf8');
  const og = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(o, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);
  assert.equal(og.orgLabelLoaded({}, '6315e4de-839f', true), 'Silinmiş işletme (#6315e4de)');
  assert.equal(og.orgLabelLoaded({ x: 'Otobüs A.Ş.' }, 'x', true), 'Otobüs A.Ş.');
  const page = await readFile(new URL('../src/app/admin/payments/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /<summary[^>]*>Teknik ayrıntı<\/summary>/);
});

test('w2: verticals and CANCEL_NO_REFUND in Turkish, reason of a closing below zero', async () => {
  const m = await load();
  assert.equal(m.verticalText('CAR'), 'Araç');
  assert.equal(m.verticalText('BUS'), 'Otobüs');
  assert.match(m.reasonText('CANCEL_NO_REFUND'), /iade yok/);
  const notes = m.rowNotes({ currency: 'TRY', cancelledSales: 0, airlineSettled: 0, wayloDiscount: 0, providerTransferred: 0, ledgerDebits: 0,
    sales: 0, opening: 0, released: 0, reservedForPayout: 1099.98, closing: -1099.98 });
  assert.equal(notes.length, 1);
  assert.match(notes[0], /Eksi kapanış/);
  assert.equal(m.rowNotes({ currency: 'TRY', cancelledSales: 0, airlineSettled: 0, wayloDiscount: 0, providerTransferred: 0, ledgerDebits: 0,
    opening: 100, released: 0, reservedForPayout: 50, closing: 50 }).length, 0);
});

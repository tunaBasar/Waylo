import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/item-cancel.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

const hotel = { id: 'h', vertical: 'HOTEL' };
const flight = { id: 'f', vertical: 'FLIGHT' };

test('labels and toasts per vertical', () => {
  assert.equal(m.itemCancelLabel('HOTEL'), 'Bu oteli iptal et');
  assert.equal(m.itemCancelLabel('CAR'), 'Bu aracı iptal et');
  assert.equal(m.itemCancelLabel('BUS'), 'Bu bileti iptal et');
  assert.equal(m.itemCancelToast('HOTEL'), 'Otel iptal edildi');
  assert.equal(m.itemCancelToast('CAR'), 'Araç iptal edildi');
  assert.equal(m.itemCancelToast('BUS'), 'Bilet iptal edildi');
});

test('refund line: amount to the card, or no refund text', () => {
  assert.equal(m.itemRefundLine(1250, '₺1.250,00'), 'İade: ₺1.250,00, kartınıza');
  assert.equal(m.itemRefundLine(0, '₺0,00'), 'Bu iptalde iade yapılmaz: iptal koşulu gereği tutar işletmeye ödenir.');
  assert.equal(m.itemRefundLine(null, ''), m.ITEM_CANCEL_NO_REFUND);
});

test('per item cancel needs a confirmed order with more than one active item', () => {
  const items = [hotel, flight];
  assert.equal(m.canCancelSingleItem('CONFIRMED', items, hotel, true, false), true);
  assert.equal(m.canCancelSingleItem('CONFIRMED', [hotel], hotel, true, false), false);
  assert.equal(m.canCancelSingleItem('CONFIRMED', [hotel, { id: 'x', vertical: 'CAR', cancelOutcome: 'REFUND' }], hotel, true, false), true);
  assert.equal(m.canCancelSingleItem('CONFIRMED', [hotel, { id: 'x', vertical: 'CAR', cancelOutcome: 'REFUND' }], hotel, true, true), false);
  assert.equal(m.canCancelSingleItem('PENDING', items, hotel, true, false), false);
  assert.equal(m.canCancelSingleItem('CONFIRMED', items, hotel, false, false), false);
  assert.equal(m.canCancelSingleItem('CONFIRMED', items, hotel, true, true), false);
  assert.equal(m.canCancelSingleItem('CONFIRMED', items, flight, true, false), false);
  assert.equal(m.canCancelSingleItem('CONFIRMED', items, { ...hotel, cancelOutcome: 'REFUND' }, true, false), false);
});

test('cancelled item prefix only inside a confirmed order', () => {
  assert.equal(m.cancelledItemPrefix('CONFIRMED', 'REFUND'), 'İptal edildi. ');
  assert.equal(m.cancelledItemPrefix('CANCELLED', 'REFUND'), '');
  assert.equal(m.cancelledItemPrefix('CONFIRMED', null), '');
});

const tl = (v) => `₺${v.toFixed(2).replace('.', ',')}`;

test('12.11: a split order names every payer with his part, the viewer marked (siz)', () => {
  const payers = [{ userId: 'u1', displayName: 'Gamze Ö.', amount: 1000 }, { userId: 'u2', displayName: 'Ahmet D.', amount: 1000 }];
  assert.equal(m.payerRefundLine(2000, payers, 'u1', tl), 'İade: ₺2000,00. Gamze Ö. (siz) ₺1000,00, Ahmet D. ₺1000,00');
  assert.equal(m.payerRefundLine(2000, payers, 'u3', tl), 'İade: ₺2000,00. Gamze Ö. ₺1000,00, Ahmet D. ₺1000,00');
  assert.equal(m.payerRefundLine(500, [{ userId: 'u2', displayName: null, amount: 500 }, { userId: 'u1', amount: 0 }], 'u1', tl),
    'İade: ₺500,00. Katılımcı ₺500,00');
});

test('12.11: single payer order or no refund keeps the old line', () => {
  assert.equal(m.payerRefundLine(2000, [], 'u1', tl), null);
  assert.equal(m.payerRefundLine(2000, null, 'u1', tl), null);
  assert.equal(m.payerRefundLine(0, [{ userId: 'u1', amount: 10 }], 'u1', tl), null);
});

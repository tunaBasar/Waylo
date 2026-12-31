import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/own-sales.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { ownSaleFormErrors, ownSoldText, committedRooms, ownSaleErrorText, ownSaleSummary, ownSaleNights } =
  await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const ok = { roomTypeId: 'rt', checkIn: '2027-01-10', checkOut: '2027-01-12', rooms: '1', guestName: '', note: '' };

test('form: a correct sale has no errors', () => {
  assert.deepEqual(ownSaleFormErrors(ok, '2027-01-01'), {});
});

test('form: checkout before checkin, too many nights, past checkin, bad rooms', () => {
  assert.equal(ownSaleFormErrors({ ...ok, checkOut: '2027-01-10' }, '2027-01-01').checkOut, 'Çıkış, girişten sonra olmalı.');
  assert.match(ownSaleFormErrors({ ...ok, checkOut: '2027-03-20' }, '2027-01-01').checkOut, /60 gece/);
  assert.equal(ownSaleFormErrors(ok, '2027-01-20').checkIn, 'Giriş tarihi geçmişte olamaz.');
  assert.ok(ownSaleFormErrors({ ...ok, rooms: '0' }, '2027-01-01').rooms);
  assert.ok(ownSaleFormErrors({ ...ok, roomTypeId: '' }, '2027-01-01').roomTypeId);
});

test('day cell says "Sizin satışınız: 2" and nothing when zero', () => {
  assert.equal(ownSoldText(2), 'Sizin satışınız: 2');
  assert.equal(ownSoldText(0), null);
  assert.equal(ownSoldText(undefined), null);
});

test('committed rooms include own sold', () => {
  assert.equal(committedRooms({ held: 1, confirmed: 2, ownSold: 3 }), 6);
  assert.equal(committedRooms({ held: 1, confirmed: 2 }), 3);
});

test('server refusal names the first missing day in Turkish', () => {
  assert.equal(ownSaleErrorText('OWN_SALE_NO_ROOM', 'Not enough free rooms on 2027-01-11 (free: 0)'),
    '11.01.2027 gecesinde yeterli boş oda yok (boş: 0). Satış kaydedilmedi.');
  assert.match(ownSaleErrorText('INVENTORY_BELOW_COMMITTED', 'Available capacity ... on 2027-02-03'), /^03\.02\.2027/);
  assert.equal(ownSaleErrorText('OTHER', 'x'), null);
});

test('summary and nights', () => {
  assert.equal(ownSaleNights('2027-03-30', '2027-04-01'), 2);
  assert.equal(ownSaleSummary({ checkIn: '2027-01-10', checkOut: '2027-01-12', rooms: 1 }), '10.01.2027 - 12.01.2027, 2 gece, 1 oda');
});

test('a lowered room count is noticed, a raised or cleared one is not', async () => {
  const { allotmentLowered } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  const saved = d => ({ '2027-01-20': 5, '2027-01-21': 5 })[d];
  assert.equal(allotmentLowered({ '2027-01-20': '4' }, saved), true);
  assert.equal(allotmentLowered({ '2027-01-20': '6', '2027-01-21': '' }, saved), false);
  assert.equal(allotmentLowered({ '2027-01-22': '1' }, saved), false);
});

test('upcoming own sales drop taken back and past stays, sorted by arrival', async () => {
  const { upcomingOwnSales, OWN_SALE_BUTTON } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  const list = [
    { id: 'b', checkIn: '2027-01-05', checkOut: '2027-01-07', cancelledAt: null },
    { id: 'a', checkIn: '2027-01-01', checkOut: '2027-01-02', cancelledAt: null },
    { id: 'x', checkIn: '2027-01-03', checkOut: '2027-01-04', cancelledAt: '2027-01-01T10:00:00Z' },
    { id: 'p', checkIn: '2026-12-30', checkOut: '2027-01-01', cancelledAt: null },
  ];
  assert.deepEqual(upcomingOwnSales(list, '2027-01-01').map(s => s.id), ['a', 'b']);
  assert.equal(OWN_SALE_BUTTON, 'Telefonla gelen rezervasyonu ekle');
});

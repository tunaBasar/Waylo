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

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// D138 one path: remember the old item, the line, the automatic link and the shared D139 search.
const help = await readFile(new URL('../src/lib/company-cancel-help.ts', import.meta.url), 'utf8');
const flow = (await readFile(new URL('../src/lib/date-change-flow.ts', import.meta.url), 'utf8'))
  .replace(/import \{[^}]*\} from '@\/lib\/company-cancel-help';\n/, help);
const js = ts.transpileModule(flow, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

const hotel = { id: 'h', vertical: 'HOTEL', description: 'Mavi Konak Kaş · Standart · 22.01.2027-25.01.2027, 3 gece, 1 oda', checkIn: '2027-01-22', checkOut: '2027-01-25', hotelId: 'hid', adults: 2 };
const bus = { id: 'b', vertical: 'BUS', description: 'Ankara - İzmir, 20.01.2027 21:30, biniş AŞTİ, koltuk 11, 12', pickupAt: '2027-01-20T21:30:00', returnAt: '2027-01-21T06:30:00' };
const car = { id: 'c', vertical: 'CAR', description: 'Renault Clio, Lacivert Rent', pickupBranchId: 'br1', returnBranchId: 'br2', pickupAt: '2027-01-20T10:00:00', returnAt: '2027-01-23T10:00:00' };

test('the line names the booking as the customer knows it', () => {
  assert.equal(m.dateChangeLabel(hotel), 'Mavi Konak Kaş, 22-25 Ocak');
  assert.equal(m.dateChangeLabel(bus), 'Ankara - İzmir, 20-21 Ocak');
  assert.equal(m.shortRange('2027-01-30', '2027-02-02'), '30 Ocak - 2 Şubat');
  assert.equal(m.dateChangeLabel(car), 'Renault Clio, 20-23 Ocak');
});

test('bus and car open the D139 search prefilled, the hotel its own page', () => {
  assert.equal(m.rebookHref(hotel), '/hotels/hid?adults=2');
  assert.equal(m.rebookHref(bus), '/bus?from=Ankara&to=%C4%B0zmir&date=2027-01-20&adults=2');
  assert.match(m.rebookHref(car), /^\/vehicles\?branch=br1&returnBranch=br2&pickup=2027-01-20&return=2027-01-23/);
  assert.equal(m.rebookHref({ id: 'x', vertical: 'BUS', description: 'bozuk' }), '/bus');
});

test('i4-cift-3: the chosen new days travel to the hotel page, a broken pair stays out', () => {
  assert.equal(m.rebookHref(hotel, { checkIn: '2027-02-19', checkOut: '2027-02-21' }), '/hotels/hid?checkIn=2027-02-19&checkOut=2027-02-21&adults=2');
  assert.equal(m.rebookHref(hotel, { checkIn: '2027-02-21', checkOut: '2027-02-19' }), '/hotels/hid?adults=2');
  assert.equal(m.rebookHref(hotel, { checkIn: '2027-02-19', checkOut: '' }), '/hotels/hid?adults=2');
  assert.equal(m.DATE_CHANGE_CONFIRM.replace('{label}', 'Mavi Konak Kaş, 22-25 Ocak').replace('{refund}', '4.090,00 ₺'),
    'Mavi Konak Kaş, 22-25 Ocak iptal edilecek, 4.090,00 ₺ kartınıza iade edilir. Emin misiniz?');
});

test('the created order links by itself only when it is new, of the same kind and nothing is linked yet', () => {
  const active = { oldOrderId: 'old', oldItemId: 'h', vertical: 'HOTEL', label: 'x', currency: 'TRY' };
  assert.equal(m.orderToLink(active, { id: 'new', items: [{ vertical: 'HOTEL' }] }), 'new');
  assert.equal(m.orderToLink(active, { id: 'new', items: [{ vertical: 'FLIGHT' }] }), null);
  assert.equal(m.orderToLink(active, { id: 'old', items: [{ vertical: 'HOTEL' }] }), null);
  assert.equal(m.orderToLink({ ...active, newOrderId: 'new' }, { id: 'new2', items: [{ vertical: 'HOTEL' }] }), null);
  assert.equal(m.orderToLink(null, { id: 'new', items: [{ vertical: 'HOTEL' }] }), null);
});

test('the line shows on hotel, search, cart and payment pages only', () => {
  for (const p of ['/hotels/hid', '/hotels', '/bus', '/vehicles', '/cart', '/orders']) assert.ok(m.dateChangeShownOn(p), p);
  for (const p of ['/', '/flights', '/profile', '/hotelsx']) assert.ok(!m.dateChangeShownOn(p), p);
});

test('the tab remembers it, a broken entry is nothing', () => {
  const map = new Map();
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
  const v = { oldOrderId: 'old', oldItemId: 'h', vertical: 'HOTEL', label: 'Mavi Konak Kaş, 22-25 Ocak', currency: 'TRY' };
  m.saveDateChange(v, store);
  assert.deepEqual(m.readDateChange(store), v);
  m.clearDateChange(store);
  assert.equal(m.readDateChange(store), null);
  map.set(m.DATE_CHANGE_KEY, '{bozuk');
  assert.equal(m.readDateChange(store), null);
});

test('y3-2: old and new days side by side, a mismatch stops the payment, the nights are kept', () => {
  const a = { oldOrderId: 'o', oldItemId: 'i', vertical: 'HOTEL', label: 'Otel, 20-23 Ocak', currency: 'TRY',
    oldFrom: '2027-01-20', oldTo: '2027-01-23', wantFrom: '2027-01-27', wantTo: '2027-01-30' };
  assert.equal(m.dateChangeInstead(a), '20-23 Ocak yerine 27-30 Ocak');
  assert.equal(m.dateChangeMismatch(a, 'HOTEL', '2027-01-27', '2027-01-30'), null);
  assert.equal(m.dateChangeMismatch(a, 'HOTEL', '2027-01-20', '2027-01-23'),
    'Bu teklifin tarihleri (20-23 Ocak) seçtiğiniz yeni tarihlerle (27-30 Ocak) aynı değil. Ödeme yapmayın, yeni tarihleri yeniden arayın.');
  assert.equal(m.dateChangeMismatch(a, 'CAR', '2027-01-20', '2027-01-23'), null); // another kind of item
  assert.equal(m.dateChangeMismatch({ ...a, wantFrom: null, wantTo: null }, 'HOTEL', '2027-01-20', '2027-01-23'), null);
  assert.equal(m.dateChangeMismatch({ ...a, newOrderId: 'n' }, 'HOTEL', '2027-01-20', '2027-01-23'), null);
  assert.equal(m.keepNights('2027-01-20', '2027-01-23', '2027-01-27'), '2027-01-30');
  assert.equal(m.keepNights('2027-01-30', '2027-02-02', '2027-02-27'), '2027-03-02');
  assert.equal(m.keepNights('', '', '2027-01-27'), '');
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// hotel-arrivals imports the labels of own-sales: load both, the import is swapped for the loaded module
const compile = async p => ts.transpileModule(await readFile(new URL(p, import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const own = await compile('../src/lib/own-sales.ts');
const ownUrl = 'data:text/javascript;base64,' + Buffer.from(own).toString('base64');
const ownMod = await import(ownUrl);
const m = await import('data:text/javascript;base64,' + Buffer.from((await compile('../src/lib/hotel-arrivals.ts')).replace("'./own-sales'", `'${ownUrl}'`)).toString('base64'));

const waylo = { orderItemId: 'i1', orderId: '8d6fb3f9-xx', description: 'Deniz manzaralı', checkIn: '2027-01-20', checkOut: '2027-01-22',
  guestFirstName: 'Ayşe', guestLastName: 'Demir', adults: 2, childrenCount: 1, roomGuests: [{ adults: 2, childrenAges: [5] }, { adults: 1 }],
  voucherStatus: 'REDEEMED', redeemedAt: '2027-01-20T11:20:00Z' };

test('a Waylo stay: names per room from the special request, rooms and persons, paid, scanned time, no amount', () => {
  const r = m.wayloRow(waylo, { orderItemId: 'i1', text: 'Yüksek kat', guestNames: [['Ayşe Demir', 'Ali Demir'], ['Can Demir']] });
  assert.deepEqual(r.names, ['Ayşe Demir', 'Ali Demir', 'Can Demir']);
  assert.equal(r.rooms, 2); assert.equal(r.persons, 4); assert.equal(r.nights, 2);
  assert.equal(r.paidText, "Waylo'dan ödendi");
  assert.equal(m.scannedText(r.scannedAt), 'Giriş yaptı, 14:20');
  assert.equal(r.request, 'Yüksek kat');
  assert.ok(!('amount' in r));
  assert.deepEqual(m.wayloRow({ ...waylo, roomGuests: null }, undefined).names, ['Ayşe Demir']);
  assert.equal(m.wayloRow({ ...waylo, voucherStatus: 'NO_SHOW', redeemedAt: null }, undefined).noShow, true);
});

test('y6: lead guest first, then the further guests; without names who booked; never an empty heading', () => {
  const bare = { ...waylo, guestFirstName: null, guestLastName: null };
  assert.deepEqual(m.wayloRow(waylo, { orderItemId: 'i1', text: null, guestNames: [['Ali Demir'], ['Can Demir']] }).names, ['Ayşe Demir', 'Ali Demir', 'Can Demir']);
  assert.deepEqual(m.wayloRow({ ...bare, bookerName: 'Barış K.' }, undefined).names, ['Barış K. (rezervasyonu yapan)']);
  const none = m.wayloRow(bare, undefined);
  assert.deepEqual(none.names, []);
  assert.equal(m.rowTitle(none), 'Sipariş #8d6fb3f9, misafir adı girilmedi');
  assert.equal(m.rowTitle({ names: [], orderCode: null, source: 'OWN' }), 'Telefon rezervasyonu, misafir adı girilmedi');
});

test('y6: the row says what the reception can do and what happens by itself, no money words', () => {
  const open = m.wayloRow({ ...waylo, voucherStatus: 'ISSUED', redeemedAt: null }, undefined);
  const t = m.rowHintText(open);
  assert.match(t, /20\.01\) 00:00'dan .* \(22\.01\) 12:00'ye kadar okutun/);
  assert.match(t, /kendiliğinden "Gelmedi"/);
  assert.ok(!/aktar|iade|ödeme/i.test(t));
  assert.equal(m.rowHintText(m.wayloRow(waylo, undefined)), null);
  assert.match(m.rowHintText(m.wayloRow({ ...waylo, voucherStatus: 'NO_SHOW', redeemedAt: null }, undefined)), /Gelmedi" oldu/);
});

test('own sales join the same list with phone, source and the list rules of the server', () => {
  const s = { id: 's1', hotelId: 'h', roomTypeId: 'rt', checkIn: '2027-01-20', checkOut: '2027-01-21', rooms: 1, guestName: 'Zeynep Kaya', note: 'Geç gelir',
    createdBy: 'u', createdAt: '', cancelledAt: null, guestPhone: '0532 111 22 33', persons: 2, source: 'WHATSAPP' };
  assert.equal(m.ownSaleOnList(s, 'ARRIVING', '2027-01-20'), true);
  assert.equal(m.ownSaleOnList(s, 'DEPARTING', '2027-01-21'), true);
  assert.equal(m.ownSaleOnList(s, 'IN_HOUSE', '2027-01-21'), false);
  assert.equal(m.ownSaleOnList({ ...s, cancelledAt: 'x' }, 'ARRIVING', '2027-01-20'), false);
  const o = m.ownRow(s, 'Standart');
  assert.equal(o.paidText, 'Kendi satışınız (WhatsApp)');
  assert.equal(o.phone, '0532 111 22 33');
  const list = m.mergeArrivals([m.wayloRow(waylo, undefined)], [o, m.ownRow({ ...s, id: 's2', guestName: null }, 'Standart')], '');
  assert.deepEqual(list.map(x => x.key), ['w:i1', 'o:s1', 'o:s2']);
  assert.deepEqual(m.mergeArrivals([], [o], 'zeynep').map(x => x.key), ['o:s1']);
  assert.equal(ownMod.OWN_SALE_SOURCE_LABEL.WALK_IN, 'Kapıdan');
});

test('the no-show sentence says what the code does', async () => {
  assert.match(m.NO_SHOW_TEXT, /12:00'ye kadar okutulmazsa/);
  const svc = await readFile(new URL('../../package-booking-service/src/main/java/com/waylo/packagebookingservice/service/VoucherService.java', import.meta.url), 'utf8');
  assert.match(svc, /CHECK_OUT_TIME = LocalTime\.NOON/);
});

test('reception: Gelenler in the hotel menu and as the start page of hotel staff', async () => {
  const shell = await readFile(new URL('../src/app/partner/PartnerShell.tsx', import.meta.url), 'utf8');
  assert.match(shell, /href: '\/partner\/arrivals', label: 'Gelenler'/);
  const start = await readFile(new URL('../src/app/partner/page.tsx', import.meta.url), 'utf8');
  assert.match(start, /isHotelStaffOnly\(membership\) && <HotelArrivals compact \/>/);
});

test('D146 rooms of one order: next to each other, "Aynı siparişte 3 oda (2/3)"', () => {
  const rows = [{ key: 'a', orderCode: '#1', names: ['Ali'] }, { key: 'x', orderCode: '#2', names: ['Bora'] },
    { key: 'b', orderCode: '#1', names: ['Ali'] }, { key: 'o', orderCode: null, names: [] }, { key: 'c', orderCode: '#1', names: ['Ali'] }];
  const g = m.groupByOrder(rows);
  assert.deepEqual(g.map(r => r.key), ['a', 'b', 'c', 'x', 'o']);
  assert.equal(m.sameOrderText(g, g[1]), 'Aynı siparişte 3 oda (2/3)');
  assert.equal(m.sameOrderText(g, g[3]), null);
  assert.equal(m.sameOrderText(g, g[4]), null);
});

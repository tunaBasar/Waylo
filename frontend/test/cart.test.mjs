import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

let sequence = 0;
async function mod() {
  const source = await readFile(new URL('../src/lib/cart.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${sequence++}`);
}
const item = (id, vertical, request, amount = 100, currency = 'TRY') => ({ id, vertical, label: id, amount, currency, request });

test('addItem ignores duplicates and respects the limit', async () => {
  const { addItem, CART_MAX_ITEMS } = await mod();
  let c = addItem([], item('a', 'HOTEL', { quoteId: 'q1' }));
  c = addItem(c, item('b', 'HOTEL', { quoteId: 'q1' }));
  assert.equal(c.length, 1);
  for (let i = 0; i < 20; i++) c = addItem(c, item(`x${i}`, 'CAR', { n: i }));
  assert.equal(c.length, CART_MAX_ITEMS);
});

test('removeItem and totals', async () => {
  const { removeItem, totalsByCurrency, hasMixedCurrency } = await mod();
  const c = [item('a', 'HOTEL', {}, 100), item('b', 'CAR', {}, 50.5)];
  assert.deepEqual(totalsByCurrency(c), { TRY: 150.5 });
  assert.equal(removeItem(c, 'a').length, 1);
  assert.equal(hasMixedCurrency([...c, item('c', 'BUS', {}, 1, 'EUR')]), true);
});

test('toPackageRequest flattens request and trims promo', async () => {
  const { toPackageRequest } = await mod();
  const r = toPackageRequest([item('a', 'HOTEL', { quoteId: 'q' })], ' SUMMER ');
  assert.deepEqual(r, { items: [{ vertical: 'HOTEL', quoteId: 'q' }], promoCode: 'SUMMER' });
  assert.deepEqual(toPackageRequest([item('a', 'HOTEL', { quoteId: 'q' })], '  '), { items: [{ vertical: 'HOTEL', quoteId: 'q' }] });
});

test('toPackageRequest puts the customer as lead guest on hotel items only (F31)', async () => {
  const { toPackageRequest } = await mod();
  const r = toPackageRequest([item('a', 'HOTEL', { quoteId: 'q' }), item('b', 'CAR', { offerId: 'o' })], undefined,
    { firstName: ' Ayşe ', lastName: 'Yılmaz' });
  assert.deepEqual(r.items[0], { vertical: 'HOTEL', quoteId: 'q', guestFirstName: 'Ayşe', guestLastName: 'Yılmaz' });
  assert.deepEqual(r.items[1], { vertical: 'CAR', offerId: 'o' });
  // no name known: nothing is sent, the backend stores null
  assert.deepEqual(toPackageRequest([item('a', 'HOTEL', { quoteId: 'q' })], undefined, { firstName: '  ', lastName: null }).items[0],
    { vertical: 'HOTEL', quoteId: 'q' });
  // e2e 2026-11-26: the account "Musteri" / "E2E" made the backend reject the whole purchase; invalid parts are dropped
  assert.deepEqual(toPackageRequest([item('a', 'HOTEL', { quoteId: 'q' })], undefined, { firstName: 'Müşteri', lastName: 'E2E' }).items[0],
    { vertical: 'HOTEL', quoteId: 'q', guestFirstName: 'Müşteri' });
});

test('isValidGuestName mirrors the backend rule', async () => {
  const { isValidGuestName } = await mod();
  for (const ok of ['Ayşe', 'Hacı Mehmet', 'Öztürk-Şahin', "O'Neil", 'İlker']) assert.equal(isValidGuestName(ok), true, ok);
  for (const bad of ['', '   ', 'E2E', 'Ali1', 'a'.repeat(81), 'x@y', null, undefined]) assert.equal(isValidGuestName(bad), false, String(bad));
});

test('parseCart is defensive; itemIndexMessage', async () => {
  const { parseCart, itemIndexMessage } = await mod();
  assert.deepEqual(parseCart('nope'), []);
  assert.deepEqual(parseCart('{"a":1}'), []);
  assert.equal(parseCart(JSON.stringify([item('a', 'CAR', {})])).length, 1);
  assert.equal(itemIndexMessage(1, [item('a', 'CAR', {}), item('b', 'BUS', {})]), '2. kalem (b)');
  assert.equal(itemIndexMessage(5, []), null);
});

function fakeBrowser(userId) {
  const store = new Map();
  if (userId) store.set('waylo_user', JSON.stringify({ id: userId }));
  globalThis.window = {
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
    dispatchEvent: () => true,
  };
  return store;
}

test('cart is keyed by user, other users and guests see nothing', async () => {
  const m = await mod();
  const store = fakeBrowser('u1');
  m.saveCart([item('a', 'HOTEL', { q: 1 })]);
  assert.ok(store.has('waylo_cart.u1'));
  assert.equal(m.loadCart().length, 1);
  assert.equal(m.loadCart('u2').length, 0);
  store.delete('waylo_user');
  assert.equal(m.loadCart().length, 0);
  m.saveCart([item('b', 'CAR', {})]); // guest: not persisted
  assert.deepEqual([...store.keys()], ['waylo_cart.u1']);
  delete globalThis.window;
});

test('logout clears the current user cart', async () => {
  const m = await mod();
  const store = fakeBrowser('u1');
  m.saveCart([item('a', 'HOTEL', { q: 1 })]);
  m.clearCart();
  assert.equal(store.has('waylo_cart.u1'), false);
  delete globalThis.window;
});

test('legacy key is removed and not adopted', async () => {
  const m = await mod();
  const store = fakeBrowser('u1');
  store.set('waylo_cart', JSON.stringify([item('old', 'HOTEL', { q: 9 })]));
  assert.deepEqual(m.loadCart(), []);
  assert.equal(store.has('waylo_cart'), false);
  assert.equal(store.has('waylo_cart.u1'), false);
  delete globalThis.window;
});

const bus = () => item('b1', 'BUS', { tripId: 't', passengers: [
  { seatNo: 1, name: 'Ali', gender: 'MALE', identityType: 'TCKN', identityNumber: '10000000146' },
  { seatNo: 2, name: 'Ayse', gender: 'FEMALE', identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: 'DE' },
] });

test('stripIdentities removes identityNumber from bus passengers without mutating', async () => {
  const { stripIdentities } = await mod();
  const b = bus();
  const car = item('c', 'CAR', { identityNumber: 'keep' });
  const out = stripIdentities([b, car]);
  assert.ok(out[0].request.passengers.every(p => !('identityNumber' in p)));
  assert.equal(out[0].request.passengers[1].nationality, 'DE');
  assert.equal(out[1], car);
  assert.equal(b.request.passengers[0].identityNumber, '10000000146');
  assert.ok(!JSON.stringify(out).includes('10000000146'));
  assert.ok(!JSON.stringify(out).includes('U1234567'));
});

test('needsIdentity: stripped bus item yes, full bus item and other verticals no', async () => {
  const { needsIdentity, stripIdentities } = await mod();
  assert.equal(needsIdentity(stripIdentities([bus()])[0]), true);
  assert.equal(needsIdentity(bus()), false);
  assert.equal(needsIdentity(item('c', 'CAR', {})), false);
  assert.equal(needsIdentity(item('b', 'BUS', { passengers: [] })), true);
});

test('withIdentities sets identity fields by index, nationality only for passports', async () => {
  const { withIdentities, stripIdentities, needsIdentity } = await mod();
  const stripped = stripIdentities([bus()])[0];
  const out = withIdentities(stripped, [
    { identityType: 'TCKN', identityNumber: '10000000146', nationality: 'DE' },
    { identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: 'DE' },
  ]);
  assert.equal(needsIdentity(out), false);
  assert.equal('nationality' in out.request.passengers[0], false);
  assert.equal(out.request.passengers[1].nationality, 'DE');
});

const flight = () => item('f1', 'FLIGHT', { offerId: 'o1', passengerFirstName: 'Ali', passengerLastName: 'Veli', identityType: 'TCKN', identityNumber: '10000000146' });

test('flight item: stripIdentities drops identityNumber only, needsIdentity follows', async () => {
  const { stripIdentities, needsIdentity } = await mod();
  const f = flight();
  const out = stripIdentities([f])[0];
  assert.equal('identityNumber' in out.request, false);
  assert.equal(out.request.identityType, 'TCKN');
  assert.equal(f.request.identityNumber, '10000000146');
  assert.equal(needsIdentity(out), true);
  assert.equal(needsIdentity(f), false);
});

test('flight item: withIdentities sets request fields, nationality only for passports', async () => {
  const { withIdentities, stripIdentities, needsIdentity } = await mod();
  const stripped = stripIdentities([flight()])[0];
  const tc = withIdentities(stripped, [{ identityType: 'TCKN', identityNumber: '10000000146', nationality: 'DE' }]);
  assert.equal(needsIdentity(tc), false);
  assert.equal('nationality' in tc.request, false);
  const pp = withIdentities(tc, [{ identityType: 'PASSPORT', identityNumber: 'U1234567', nationality: 'DE' }]);
  assert.equal(pp.request.nationality, 'DE');
});

test('toPackageRequest never contains the display-only trip of a flight item', async () => {
  const { toPackageRequest } = await mod();
  const flight = { ...item('f', 'FLIGHT', { offerId: 'o1', passengerFirstName: 'Ali' }), trip: { flightNumber: 'WD5335', departureDate: '2026-12-12' } };
  const r = toPackageRequest([flight]);
  assert.deepEqual(r, { items: [{ vertical: 'FLIGHT', offerId: 'o1', passengerFirstName: 'Ali' }] });
  assert.equal(JSON.stringify(r).includes('trip'), false);
});

const group = (n = 2) => item('g1', 'FLIGHT', {
  offerId: 'o1',
  flightPassengers: Array.from({ length: n }, (_, i) => ({ firstName: `A${i}`, lastName: 'Veli', identityType: i === 1 ? 'PASSPORT' : 'TCKN', identityNumber: i === 1 ? 'U1234567' : '10000000146', ...(i === 1 ? { nationality: 'DE' } : {}), ...(i === 0 ? { seatNumber: '3A' } : {}) })),
});

test('group flight: cartPassengerRows, stripIdentities strips every passenger, other fields stay', async () => {
  const { cartPassengerRows, stripIdentities, needsIdentity } = await mod();
  const g = group();
  assert.equal(cartPassengerRows(g).length, 2);
  const out = stripIdentities([g])[0];
  for (const p of out.request.flightPassengers) assert.equal('identityNumber' in p, false);
  assert.equal(out.request.flightPassengers[0].seatNumber, '3A');
  assert.equal(out.request.flightPassengers[1].nationality, 'DE');
  assert.equal(out.request.offerId, 'o1');
  assert.equal(g.request.flightPassengers[0].identityNumber, '10000000146');
  assert.equal(needsIdentity(g), false);
  assert.equal(needsIdentity(out), true);
  assert.equal(needsIdentity(item('e', 'FLIGHT', { offerId: 'o', flightPassengers: [] })), true);
});

test('group flight: withIdentities works per passenger and keeps names and seats', async () => {
  const { withIdentities, stripIdentities, needsIdentity } = await mod();
  const stripped = stripIdentities([group()])[0];
  const full = withIdentities(stripped, [
    { identityType: 'TCKN', identityNumber: '10000000146', nationality: 'DE' },
    { identityType: 'PASSPORT', identityNumber: 'U7654321', nationality: 'DE' },
  ]);
  assert.equal(needsIdentity(full), false);
  assert.equal(full.request.flightPassengers[0].firstName, 'A0');
  assert.equal(full.request.flightPassengers[0].seatNumber, '3A');
  assert.equal('nationality' in full.request.flightPassengers[0], false);
  assert.equal(full.request.flightPassengers[1].nationality, 'DE');
  const half = withIdentities(stripped, [{ identityType: 'TCKN', identityNumber: '10000000146' }]);
  assert.equal(needsIdentity(half), true);
  assert.equal('flightPassengers' in half.request, true);
  assert.equal('passengers' in half.request, false);
});

test('legacy flat flight item still works (one passenger on the request)', async () => {
  const { cartPassengerRows, flightItemPassengers, stripIdentities, needsIdentity } = await mod();
  const f = flight();
  assert.equal(cartPassengerRows(f).length, 1);
  assert.equal(flightItemPassengers(f), 1);
  assert.equal(flightItemPassengers(group(3)), 3);
  const out = stripIdentities([f])[0];
  assert.equal('flightPassengers' in out.request, false);
  assert.equal(needsIdentity(out), true);
});

test('toPackageRequest of a group flight item sends flightPassengers without trip', async () => {
  const { toPackageRequest } = await mod();
  const g = { ...group(), trip: { flightNumber: 'WD5335', departureDate: '2026-12-12', cabin: 'ECONOMY', passengers: 2 } };
  const r = toPackageRequest([g], 'YAZ10');
  assert.equal(r.items[0].vertical, 'FLIGHT');
  assert.equal(r.items[0].flightPassengers.length, 2);
  assert.equal(r.promoCode, 'YAZ10');
  assert.equal(JSON.stringify(r).includes('trip'), false);
  assert.equal(JSON.stringify(r).includes('WD5335'), false);
});
test('TOUR item: identities never stored, asked again, and sent under tour (DECISIONS-3112 8.3)', async () => {
  const { toPackageRequest, stripIdentities, identityNeed, needsIdentity, withIdentities } = await mod();
  const tr = { firstName: 'Ayşe', lastName: 'Yılmaz', identityType: 'TCKN', identityNumber: '10000000146', nationality: null, birthDate: '1980-01-01', guardianName: null, guardianPhone: null, guardianOf: null };
  const i = item('t', 'TOUR', { contactPhone: '+905320000000', contactEmail: 'a@b.test', departureId: 'd1', singleRooms: 0, travellers: [tr] });
  const body = toPackageRequest([i]);
  assert.deepEqual(body.items[0], { vertical: 'TOUR', contactPhone: '+905320000000', contactEmail: 'a@b.test', tour: { departureId: 'd1', singleRooms: 0, travellers: [tr] } });
  const stored = stripIdentities([i])[0];
  assert.equal(stored.request.travellers[0].identityNumber, undefined);
  assert.equal(stored.request.travellers[0].birthDate, '1980-01-01');
  assert.equal(identityNeed(stored), 'IDENTITY');
  assert.equal(needsIdentity(stored), true);
  const back = withIdentities(stored, [{ identityType: 'TCKN', identityNumber: '10000000146' }]);
  assert.equal(needsIdentity(back), false);
  assert.equal(back.request.travellers[0].firstName, 'Ayşe');
});

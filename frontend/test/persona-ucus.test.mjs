// PERSONA-FIXES-CONTRACT 7.2 to 7.7 (lane ucus): cart rule per item kind, order failure texts, exit rows, ages, limit of 9, fee.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { connStub } from './_conn.mjs';
import { rewireI18n } from './_i18n.mjs';

let sequence = 0;
async function load(path, rewrite = s => s) {
  const source = rewrite(await readFile(new URL(path, import.meta.url), 'utf8'));
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(await rewireI18n(outputText)).toString('base64')}#${sequence++}`);
}
const cart = () => load('../src/lib/cart.ts');
const connSource = await connStub();
const flight = () => load('../src/lib/flight.ts', s => connSource + '\n' + s
  .replace(/import \{[^}]+\} from '\.\/api';\n?/, '')
  .replace(/import \{ DUFFEL_ERROR_MESSAGES \} from '\.\/flight-duffel';\n?/, '')
  .replace(/\.\.\.DUFFEL_ERROR_MESSAGES,/, '')
  .replace(/import \{ PARTY_ERROR_MESSAGES \} from '\.\/flight-party';\n?/, '')
  .replace(/\.\.\.PARTY_ERROR_MESSAGES,/, '')
  .replace(/ADMIN_CANNOT_PURCHASE_MESSAGE/g, "'admin yasak'")
  .replace(/SALES_CLOSED_MESSAGE/g, "'satışa kapalı'"));
const party = () => load('../src/lib/flight-party.ts');
const seats = () => load('../src/lib/seat-map.ts');

const item = (id, vertical, request) => ({ id, vertical, label: id, amount: 100, currency: 'TRY', request });
const internal = () => item('i', 'FLIGHT', { offerId: 'o1', flightPassengers: [{ firstName: 'Ali', lastName: 'Veli', identityType: 'TCKN', identityNumber: '10000000146' }] });
const duffelNoPassport = () => item('d', 'FLIGHT', { offerId: 'DFL.off_1', flightPassengers: [{ firstName: 'Ali', lastName: 'Veli' }], passengerGender: 'm', passengerBirthDate: '1990-01-01' });
const duffelPassport = () => item('p', 'FLIGHT', { offerId: 'DFL.off_2', flightPassengers: [{ firstName: 'Ali', lastName: 'Veli' }], passportNumber: 'U1234567', passportCountry: 'DE', passportExpiry: '2030-01-01' });
const duffelGroup = () => item('g', 'FLIGHT', { offerId: 'DFL.off_3', flightPassengers: [
  { firstName: 'Ali', lastName: 'Veli', passportNumber: 'U1234567', passportCountry: 'DE', passportExpiry: '2030-01-01' },
  { firstName: 'Ayşe', lastName: 'Veli', passportNumber: 'U7654321', passportCountry: 'DE', passportExpiry: '2030-01-01' }] });
const bus = () => item('b', 'BUS', { tripId: 't', passengers: [{ seatNo: 1, name: 'Ali', identityType: 'TCKN', identityNumber: '10000000146' }] });

test('7.2 identityNeed per item kind: INTERNAL and BUS an identity, DUFFEL a passport only when asked, others nothing', async () => {
  const { identityNeed } = await cart();
  assert.equal(identityNeed(internal()), 'IDENTITY');
  assert.equal(identityNeed(bus()), 'IDENTITY');
  assert.equal(identityNeed(duffelNoPassport()), 'NONE');
  assert.equal(identityNeed(duffelPassport()), 'PASSPORT');
  assert.equal(identityNeed(duffelGroup()), 'PASSPORT');
  assert.equal(identityNeed(item('h', 'HOTEL', {})), 'NONE');
});

test('7.2 a DUFFEL item without passport never needs an identity, also restored from storage (the old cart blocked it)', async () => {
  const { needsIdentity, stripIdentities, restoreIdentities, resetCartMemory } = await cart();
  resetCartMemory();
  const d = duffelNoPassport();
  assert.equal(needsIdentity(d), false);
  const restored = restoreIdentities(stripIdentities([d]));
  assert.equal(restored[0].identityPending, undefined);
});

test('7.2 a DUFFEL item with passport: stored without the number, restored pending, filled again with withPassportNumbers', async () => {
  const { needsIdentity, stripIdentities, restoreIdentities, resetCartMemory, duffelPassportNumbers, duffelPassportsOk, withPassportNumbers } = await cart();
  resetCartMemory();
  const stored = stripIdentities([duffelPassport(), duffelGroup()]);
  assert.ok(!JSON.stringify(stored).includes('U1234567'));
  const [one, group] = restoreIdentities(stored);
  assert.equal(one.identityPending, true);
  assert.equal(group.identityPending, true);
  assert.deepEqual(duffelPassportNumbers(group), ['', '']);
  assert.equal(duffelPassportsOk(group), false);
  const filled = withPassportNumbers(group, ['U1234567', 'U7654321']);
  assert.equal(needsIdentity(filled), false);
  assert.equal(duffelPassportsOk(filled), true);
  assert.equal(filled.request.flightPassengers[1].passportCountry, 'DE');
  const oneFilled = withPassportNumbers(one, ['X12']);
  assert.equal(duffelPassportsOk(oneFilled), false, 'too short');
  assert.equal(duffelPassportsOk(withPassportNumbers(one, ['U1234567'])), true);
});

test('7.2 INTERNAL flight and BUS keep asking for the identity after a reload', async () => {
  const { needsIdentity, stripIdentities } = await cart();
  assert.equal(needsIdentity(stripIdentities([internal()])[0]), true);
  assert.equal(needsIdentity(stripIdentities([bus()])[0]), true);
  assert.equal(needsIdentity(internal()), false);
});

test('7.3 order failures say why, name the flight, never only "Sipariş oluşturulamadı."', async () => {
  const { orderFailText } = await flight();
  assert.match(orderFailText('CART_ITEM_EXPIRED', 409, 'ZZ1421 IST → AYT'), /^ZZ1421 IST → AYT: Bu ürünün ayırma süresi doldu/);
  assert.match(orderFailText('HOLD_NOT_EXTENDABLE', 409, null), /Havayolunun ayırma süresi doldu/);
  assert.match(orderFailText(null, 409, null), /yer kalmadı ya da fiyat değişti/);
  assert.match(orderFailText(null, 422, null), /süresi doldu/);
  assert.match(orderFailText(null, 503, null), /ulaşılamıyor/);
  for (const s of [0, 400, 409, 422, 500, 503]) assert.notEqual(orderFailText(null, s, null), 'Sipariş oluşturulamadı.');
});

test('7.4 exit rows: adults of 18+ without a lap infant only', async () => {
  const { exitRowBarred, EXIT_ROW_TEXT } = await seats();
  const types = ['ADULT', 'ADULT', 'ADULT', 'CHILD'];
  const births = ['1990-03-01', '2009-01-06', '', '2017-06-01'];
  // adult 0 carries the infant, adult 1 is 17 on 2027-01-05, adult 2 has no birth date yet, 3 is a child
  assert.deepEqual(exitRowBarred(types, [0], births, '2027-01-05'), [true, true, false, true]);
  assert.deepEqual(exitRowBarred(['ADULT'], [], ['2009-01-05'], '2027-01-05'), [false], 'turns 18 on the travel day');
  assert.equal(EXIT_ROW_TEXT, 'Acil çıkış sırası 18 yaşından küçükler ve kucağında bebek olan yolcular için seçilemez.');
});

test('7.4 a barred passenger loses an exit row seat, the others keep theirs', async () => {
  const { dropBarredExitSeats, exitSeatKeys } = await seats();
  const map = { segments: [{ segmentIndex: 0, cabins: [{ cabinClass: 'economy', deck: 0, aisles: 1, wingFirstRow: null, wingLastRow: null, rows: [
    { number: 37, exitRow: true, sections: [[{ type: 'SEAT', designator: '37A', available: true, price: 10 }]] },
    { number: 38, exitRow: false, sections: [[{ type: 'SEAT', designator: '38A', available: true, price: 0 }]] }] }] }] };
  const keys = exitSeatKeys(map);
  assert.ok(keys.has('0:37A'));
  assert.ok(!keys.has('0:38A'));
  const chosen = [{ segmentIndex: 0, designator: '37A', price: 10 }, { segmentIndex: 0, designator: '38A', price: 0, passengerIndex: 1 }];
  assert.deepEqual(dropBarredExitSeats(chosen, keys, [false, true]), chosen);
  assert.deepEqual(dropBarredExitSeats(chosen, keys, [true, false]), [chosen[1]]);
});

test('7.5 card titles carry the search age, a birth date of another age names passenger and age', async () => {
  const { typedPassengerTitle, typedBirthDateError, partyAges, withPassenger } = await party();
  assert.equal(typedPassengerTitle(2, 'CHILD', 9), '3. yolcu · Çocuk (9 yaş)');
  assert.equal(typedPassengerTitle(3, 'INFANT', 0), '4. yolcu · Bebek (1 yaşından küçük)');
  assert.equal(typedPassengerTitle(0, 'ADULT', null), '1. yolcu · Yetişkin');
  assert.deepEqual(partyAges({ adults: 2, childAges: [9], infantAges: [1] }), [null, null, 9, 1]);
  // 14 on the travel day fits CHILD, but the search said 9 (the old check let it through)
  const err = typedBirthDateError('CHILD', '2012-06-01', '2027-01-05', { index: 2, age: 9 });
  assert.equal(err, '3. yolcu: doğum tarihi aramada yazdığınız yaşla (9) uyuşmuyor.');
  assert.equal(withPassenger('3. yolcu: ', 2, err), err);
  assert.equal(typedBirthDateError('CHILD', '2017-06-01', '2027-01-05', { index: 2, age: 9 }), null);
});

test('7.6 more than 9: the limit is said, never lowered silently', async () => {
  const { overPassengerLimit, MAX_PASSENGERS_TEXT } = await party();
  assert.equal(MAX_PASSENGERS_TEXT, 'Tek seferde en fazla 9 yolcu için bilet alınabilir.');
  assert.equal(overPassengerLimit('30'), true);
  assert.equal(overPassengerLimit('9'), false);
  assert.equal(overPassengerLimit(null), false);
});

test('7.7 the service fee is in every flight price, the same number as the cart total', async () => {
  const { groupTotalText, withServiceFee, priceNoteText } = await flight();
  assert.equal(groupTotalText(2, 3300, 'TRY', 49).replace(/\u00a0/g, ' '), '2 yolcu: ₺3.398,00 (hizmet bedeli dahil)');
  assert.equal(groupTotalText(2, 3300, 'TRY').replace(/\u00a0/g, ' '), '2 yolcu: ₺3.300,00');
  assert.equal(withServiceFee(1650, 49, 1), 1699);
  assert.equal(withServiceFee(5000, 49, 3), 5147, 'lap infant pays no fee: seated passengers only');
  assert.equal(withServiceFee(100, 49, 1, 'EUR'), 100, 'fee only on TRY prices, as the cart');
  assert.equal(priceNoteText('kişi başı', 49, 'TRY'), 'kişi başı (hizmet bedeli dahil)');
  assert.equal(priceNoteText('kişi başı', 0, 'TRY'), 'kişi başı');
});

// ── second round (hog 31.12): per passenger seat map, fee in strip and cart lines, round trip ──

const fee = () => load('../src/lib/service-fee.ts');
const fares = () => load('../src/lib/flight-fares.ts');
const round = () => load('../src/lib/flight-round.ts', s => s
  .replace(/^import type .*$/m, '')
  .replace(/^import \{ legCartTotal \} from '\.\/plan';$/m, 'const legCartTotal = () => null;'));

test('7.4 a DUFFEL seat is available only to the passengers it is sold to, at their price; old servers unchanged', async () => {
  const { seatForPassenger, layoutFromOffer, layoutSeats } = await seats();
  const seg = { cabins: [{ cabinClass: 'ECONOMY', deck: 0, aisles: 1, wingFirstRow: null, wingLastRow: null, rows: [
    { number: 37, exitRow: true, sections: [[{ type: 'SEAT', designator: '37A', available: true, price: 1000, passengers: [{ passengerIndex: 0, price: 1000 }] }]] },
    { number: 38, exitRow: false, sections: [[{ type: 'SEAT', designator: '38A', available: true, price: 500, passengers: [{ passengerIndex: 0, price: 500 }, { passengerIndex: 1, price: 400 }] },
      { type: 'SEAT', designator: '38C', available: true, price: 300 }]] }] }] };
  const [s37, s38, old] = layoutSeats(layoutFromOffer(seg));
  assert.equal(seatForPassenger(s37, 0).available, true);
  assert.equal(seatForPassenger(s37, 1).available, false, 'the child has no service for the exit row seat');
  assert.equal(seatForPassenger(s37, 1).price, null);
  assert.equal(seatForPassenger(s38, 1).price, 400, "the child's own price");
  assert.deepEqual(seatForPassenger(old, 1), old, 'no passengers list: same for everybody');
});

test('7.7 the fare strip price carries the fee per passenger (TRY only)', async () => {
  const { fareChips } = await fares();
  const [a, b] = fareChips([{ date: '2027-01-05', minPrice: 1650, currency: 'TRY' }, { date: '2027-01-06', minPrice: 100, currency: 'EUR' }], '2027-01-05', 'Uçuş yok', 49);
  assert.match(a.priceText, /^1\.699/);
  assert.match(a.label, /hizmet bedeli dahil/);
  assert.match(b.priceText, /^100/);
  assert.match(fareChips([{ date: '2027-01-05', minPrice: 1650, currency: 'TRY' }], '')[0].priceText, /^1\.650/);
});

test('7.7 cart item lines carry the fee, the item lines add up to the total, the fee is not counted twice', async () => {
  const { cartItemShownAmount, cartFlightLegs, serviceFeeTotal } = await fee();
  const internal2 = { vertical: 'FLIGHT', amount: 3300, currency: 'TRY', request: { offerId: 'o1', flightPassengers: [{ firstName: 'A' }, { firstName: 'B' }] } };
  const duffel = { vertical: 'FLIGHT', amount: 1699, currency: 'TRY', request: { offerId: 'DFL.x', flightPassengers: [{ firstName: 'A' }] } };
  const hotel = { vertical: 'HOTEL', amount: 7300, currency: 'TRY', request: {} };
  const items = [internal2, duffel, hotel];
  assert.equal(cartItemShownAmount(internal2, 49), 3398);
  assert.equal(cartItemShownAmount(duffel, 49), 1748);
  assert.equal(cartItemShownAmount(hotel, 49), 7300);
  const cartTotal = items.reduce((t, i) => t + i.amount, 0) + serviceFeeTotal(49, cartFlightLegs(items));
  assert.equal(items.reduce((t, i) => t + cartItemShownAmount(i, 49), 0), cartTotal);
  assert.equal(cartTotal, 12446, '3300 + 1699 + 7300 + 3 x 49');
  assert.equal(cartItemShownAmount({ ...duffel, currency: 'EUR' }, 49), 1699);
});

test('7.9 the outbound leg of a round trip waits for its return, the cart says so until it is there', async () => {
  const { pendingReturnOf, onlyOutboundText, missingReturns, returnLegInCart } = await round();
  const back = '/flights?from=IST&to=AYT&date=2027-01-05&trip=round&returnDate=2027-02-20';
  assert.deepEqual(pendingReturnOf(back, '2027-01-05'), { returnDate: '2027-02-20', returnList: `${back}#leg-back` });
  assert.equal(pendingReturnOf(back, '2027-02-20'), null, 'the return leg itself');
  assert.equal(pendingReturnOf('/flights?from=IST&to=AYT&date=2027-01-05', '2027-01-05'), null, 'one way');
  assert.equal(pendingReturnOf('https://evil.example/flights?trip=round&returnDate=2027-02-20&date=2027-01-05', '2027-01-05'), null);
  assert.equal(onlyOutboundText('2027-02-20'), 'Bu yalnız gidiş uçuşu. Dönüş: 20.02.2027');
  const out = { vertical: 'FLIGHT', trip: { flightNumber: 'ZZ1', departureDate: '2027-01-05' }, round: { returnDate: '2027-02-20', returnList: `${back}#leg-back` } };
  assert.equal(missingReturns([out]).length, 1);
  const ret = { vertical: 'FLIGHT', trip: { flightNumber: 'ZZ2', departureDate: '2027-02-20' } };
  assert.equal(returnLegInCart([out, ret], '2027-02-20'), true);
  assert.equal(missingReturns([out, ret]).length, 0);
});

// ── live round (31.12): one airline sentence for DUFFEL, spoken prices, INTERNAL seats are in the fare ──

const cancel = () => load('../src/lib/cancellation.ts');
const names = () => load('../src/lib/a11y-names.ts');
const AIRLINE = 'Havayolunun ücret kurallarına göre iptal ve iade';

test('cart line of a DUFFEL flight is the airline sentence, never a platform free cancellation; unknown rules say nothing', async () => {
  const { cartItemPolicyText } = await cancel();
  const free = { policy: 'FREE_UNTIL', freeHoursBefore: null }; // the FLIGHT_DUFFEL rule that promised "başlangıcına kadar ücretsiz iptal"
  assert.equal(cartItemPolicyText('FLIGHT', { offerId: 'DFL.off_1' }, { FLIGHT_DUFFEL: free, FLIGHT: free }), AIRLINE);
  assert.equal(cartItemPolicyText('FLIGHT', { offerId: 'DFL.off_1' }, {}), AIRLINE, 'also before the rules are loaded');
  assert.equal(cartItemPolicyText('FLIGHT', { offerId: 'o1' }, {}), null, 'INTERNAL, rules not loaded: nothing');
  assert.match(cartItemPolicyText('FLIGHT', { offerId: 'o1' }, { FLIGHT: { policy: 'FREE_UNTIL', freeHoursBefore: 24 } }), /24 saat öncesine kadar ücretsiz iptal/);
  assert.equal(cartItemPolicyText('HOTEL', {}, {}), null);
});

test('order card of a DUFFEL item says the same sentence as cart and mail, not the stored NON_REFUNDABLE', async () => {
  const { orderItemPolicyText } = await cancel();
  assert.equal(orderItemPolicyText({ vertical: 'FLIGHT', flight: { supplier: 'DUFFEL' }, cancellationPolicy: 'NON_REFUNDABLE' }), AIRLINE);
  assert.equal(orderItemPolicyText({ vertical: 'FLIGHT', flight: { supplier: 'INTERNAL' }, cancellationPolicy: 'NON_REFUNDABLE' }), 'İade edilmez');
});

test('spoken prices keep two decimals when there are kuruş', async () => {
  const { selectFlightName } = await names();
  assert.match(selectFlightName('ZZ1', '2027-01-20T08:10:00', '2027-01-20T09:25:00', 2470.8, 'TRY'), /₺2\.470,80$/);
  assert.match(selectFlightName('ZZ1', '2027-01-20T08:10:00', '2027-01-20T09:25:00', 1705, 'TRY'), /₺1\.705$/);
});

test('INTERNAL seats of the chosen fare are "bilete dahil", other classes carry no price', async () => {
  const { internalSeatPriceText, internalCabinPriceText, layoutFromSeats, layoutSeatA11yLabel, layoutSeats } = await seats();
  assert.equal(internalSeatPriceText('free'), 'bilete dahil');
  assert.equal(internalSeatPriceText('notAllowed'), null);
  assert.equal(internalSeatPriceText('occupied'), null);
  const layout = layoutFromSeats([{ seatNumber: '3A', seatType: 'ECONOMY', price: 1650, available: true }, { seatNumber: '1A', seatType: 'BUSINESS', price: 4000, available: true }]);
  const eco = layout.cabins.find(c => c.seatType === 'ECONOMY'), bus = layout.cabins.find(c => c.seatType === 'BUSINESS');
  const allowed = new Set(['3A']);
  assert.equal(internalCabinPriceText(eco, allowed), 'bilete dahil');
  assert.equal(internalCabinPriceText(bus, allowed), null);
  const s1a = layoutSeats(layout).find(x => x.seatNumber === '1A');
  assert.equal(layoutSeatA11yLabel(s1a, internalSeatPriceText('notAllowed'), 'notAllowed', -1, 1).includes('₺'), false);
});

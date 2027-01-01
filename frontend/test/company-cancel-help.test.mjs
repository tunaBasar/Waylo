import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/company-cancel-help.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

// y5 (order 3b7797e2): Mavi Hat cancelled Ankara - İzmir for two, the hotel in İzmir on the arrival day stays valid
const bus = {
  id: 'b', vertical: 'BUS', description: 'Ankara - İzmir, 20.01.2027 21:30, biniş AŞTİ, koltuk 11, 12',
  cancelOutcome: 'REFUND', cancelledBy: 'SELLER', refundAmount: 2000, currency: 'TRY',
  cancelReason: 'Mavi Hat 20.01.2027 21:30 seferini iptal etti, ödemeniz iade edildi.\nFirmanın açıklaması: Araç arızası',
  pickupAt: '2027-01-20T21:30:00', returnAt: '2027-01-21T06:30:00',
};
const hotel = {
  id: 'h', vertical: 'HOTEL', description: 'Ova Butik Otel · Standart · 21.01.2027-22.01.2027, 1 gece, 1 oda',
  checkIn: '2027-01-21', checkOut: '2027-01-22', hotelId: 'hid', currency: 'TRY', freeCancellationUntil: '2027-01-18T20:59:00Z',
};

test('only a seller or Waylo cancel gets the block', () => {
  assert.equal(m.isCompanyCancel(bus), true);
  assert.equal(m.isCompanyCancel({ ...bus, cancelledBy: 'CUSTOMER' }), false);
  assert.equal(m.isCompanyCancel({ ...bus, cancelledBy: null }), false);
  assert.equal(m.isCompanyCancel({ ...bus, cancelOutcome: null }), false);
});

test('who and why: the seller text as the customer got it, else who', () => {
  assert.deepEqual(m.companyCancelWho(bus), ['Mavi Hat 20.01.2027 21:30 seferini iptal etti, ödemeniz iade edildi.', 'Firmanın açıklaması: Araç arızası']);
  assert.deepEqual(m.companyCancelWho({ ...bus, cancelReason: null, cancelledBy: 'WAYLO' }), ['Bu hizmeti Waylo iptal etti.']);
});

test('bus search prefilled with route, day and party', () => {
  const a = m.searchAction(bus);
  assert.equal(a.label, 'Aynı güzergâhta başka sefer bul');
  assert.equal(m.webHref(a), '/bus?from=Ankara&to=%C4%B0zmir&date=2027-01-20&adults=2');
});

test('hotel, car, tour and flight searches', () => {
  assert.equal(m.searchAction({ ...hotel, cancelOutcome: 'REFUND', cancelledBy: 'SELLER' }), null, 'no city known, no hotel search');
  assert.equal(m.webHref(m.searchAction(hotel, 'İzmir')), '/hotels?city=%C4%B0zmir&checkIn=2027-01-21&checkOut=2027-01-22');
  assert.equal(m.searchAction(hotel, 'İzmir').label, 'Aynı şehirde, aynı tarihlerde otel bul');
  const car = { id: 'c', vertical: 'CAR', description: 'Egea', pickupBranchId: 'p', returnBranchId: 'r', pickupAt: '2027-01-21T09:00:00', returnAt: '2027-01-23T09:00:00' };
  assert.equal(m.webHref(m.searchAction(car)), '/vehicles?branch=p&returnBranch=r&pickup=2027-01-21&return=2027-01-23&pickupTime=09%3A00&returnTime=09%3A00');
  assert.equal(m.webHref(m.searchAction({ id: 't', vertical: 'TOUR', description: 'x', tourId: 'T1' })), '/turlar/T1');
  assert.equal(m.webHref(m.searchAction({ id: 'f', vertical: 'FLIGHT', description: 'TK2312 ESB-ADB, 20.01.2027 09:00, koltuk 12A' })),
    '/flights?from=ESB&to=ADB&date=2027-01-20&adults=1');
});

test('the hotel the trip led to is named, only with its city known, never a cancelled one', () => {
  assert.deepEqual(m.dependentItems([bus, hotel], bus, { h: 'İzmir' }).map((i) => i.id), ['h']);
  assert.deepEqual(m.dependentItems([bus, hotel], bus, {}), []);
  assert.deepEqual(m.dependentItems([bus, hotel], bus, { h: 'Ankara' }), []);
  assert.deepEqual(m.dependentItems([bus, { ...hotel, cancelOutcome: 'REFUND' }], bus, { h: 'İzmir' }), []);
  // the way back: the trip leaves the hotel's city on its last day
  const back = { ...bus, description: 'İzmir - Ankara, 22.01.2027 10:00', returnAt: '2027-01-22T16:00:00' };
  assert.deepEqual(m.dependentItems([back, hotel], back, { h: 'izmir' }).map((i) => i.id), ['h']);
});

test('dependent line with the free cancellation time', () => {
  assert.equal(m.dependentText(hotel, new Date('2027-01-10T00:00:00Z')),
    "Ova Butik Otel, 21-22 Ocak hâlâ geçerli. 18 Ocak 23.59'a kadar ücretsiz iptal edebilirsiniz.");
  assert.equal(m.dependentText(hotel, new Date('2027-01-19T00:00:00Z')), 'Ova Butik Otel, 21-22 Ocak hâlâ geçerli.');
});

test('dative of clock times', () => {
  assert.equal(m.clockDative('23.59'), "'a");
  assert.equal(m.clockDative('12.00'), "'ye");
  assert.equal(m.clockDative('18.30'), "'a");
  assert.equal(m.clockDative('10.05'), "'e");
  assert.equal(m.clockDative('09.20'), "'ye");
  assert.equal(m.clockDative('06.00'), "'ya");
});

test('z7: a declined pet request searches hotels with the pets filter', () => {
  const h = { id: 'h', vertical: 'HOTEL', description: 'Mavi Konak Kaş · Standart', checkIn: '2027-01-22', checkOut: '2027-01-25' };
  assert.equal(m.isPetRequest('12 kiloluk köpeğimiz Fıstık ile geliyoruz'), true);
  assert.equal(m.isPetRequest('Bebek yatağı rica ediyoruz.'), false);
  assert.equal(m.webHref(m.declinedRequestAction(h, 'Köpeğimizle geliyoruz', 'Kaş')), '/hotels?city=Ka%C5%9F&checkIn=2027-01-22&checkOut=2027-01-25&amenities=pets_allowed');
  assert.equal(m.webHref(m.declinedRequestAction(h, 'Sessiz oda', 'Kaş')), '/hotels?city=Ka%C5%9F&checkIn=2027-01-22&checkOut=2027-01-25');
});

test('#078ba4bc: an order the company cancelled completely keeps the box; the customer cancelling the rest removes it', () => {
  const companyBus = { id: 'b', vertical: 'BUS', description: 'Ankara - İstanbul, 02.01.2027 08:00', cancelOutcome: 'REFUND', cancelledBy: 'SELLER' };
  assert.equal(m.helpBoxGone([companyBus]), false);
  assert.equal(m.helpBoxGone([companyBus, { id: 'h', vertical: 'HOTEL', description: 'Otel', cancelOutcome: 'REFUND', cancelledBy: 'CUSTOMER' }]), true);
  assert.equal(m.helpBoxGone([companyBus, { id: 'h', vertical: 'HOTEL', description: 'Otel', cancelOutcome: null }]), false);
  assert.equal(m.helpBoxGone([]), false);
});

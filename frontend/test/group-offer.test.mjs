import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const web = await load('../src/lib/group-offer.ts');
const app = await load('../../mobile/src/features/group/group-offer.ts');

test('twins: web and app export the same names', () => {
  assert.deepEqual(Object.keys(web).sort(), Object.keys(app).sort());
});

test('sums preview follows the server rule and adds up to the kuruş', () => {
  const s = web.offerSumsPreview([
    { quantity: '1', unitPrice: '12.240,00', vatRate: '10', accommodationTaxRate: '1' },
    { quantity: '2', unitPrice: '42000', vatRate: '20' },
  ], 44);
  assert.equal(s.vat[0].amount, 1102.7);
  assert.equal(s.accommodationTax, 110.27);
  assert.equal(s.vat[1].amount, 14000);
  assert.equal(Math.round((s.base + s.vatTotal + s.accommodationTax) * 100), Math.round(s.total * 100));
  assert.equal(s.total, 96240);
  assert.equal(s.perPerson, 2187.27);
  assert.equal(web.offerSumsPreview([{ quantity: 'x', unitPrice: '1', vatRate: '20' }], 1), null);
});

test('seller shows only known values, never a placeholder', () => {
  const labels = { unvan: 'Şirket unvanı', vergiNo: 'Vergi numarası', vergiDairesi: 'Vergi dairesi', adres: 'Şirket adresi' };
  assert.deepEqual(web.sellerLines({ unvan: '', vergiNo: '' }, labels), []);
  assert.deepEqual(web.sellerLines({ unvan: 'Waylo A.Ş.' }, labels), [{ label: 'Şirket unvanı', value: 'Waylo A.Ş.' }]);
  assert.deepEqual(web.missingSellerLabels({ unvan: 'Waylo A.Ş.' }, labels), ['Vergi dairesi', 'Vergi numarası', 'Şirket adresi']);
});

test('institution and age groups are optional and checked like the server', () => {
  const ok = () => true;
  assert.equal(web.validateInstitution(web.EMPTY_INSTITUTION, ok).body, null);
  const bad = web.validateInstitution({ title: 'Okul', taxOffice: '', taxNumber: '123', phone: '12' }, () => false);
  assert.ok(bad.errors['institution.taxNumber']);
  assert.ok(bad.errors['institution.phone']);
  const g = web.validateAgeGroups({ ...web.EMPTY_AGE_GROUPS, kids13to17: '40', leaders: '5' }, 4);
  assert.equal(g.children, 40);
  assert.ok(g.errors['ageGroups.leaders']);
  assert.equal(web.validateAgeGroups(web.EMPTY_AGE_GROUPS, 4).body, null);
  assert.equal(web.ageGroupsText({ infants: null, kids3to6: 0, kids7to12: null, kids13to17: 40, seniors: null, girls: 22, boys: 22, leaders: 4 }),
    '13-17 yaş: 40, Kız: 22, Erkek: 22, Öğretmen ya da grup lideri: 4');
});

test('offer details: ready sentences are a start, wrong stars are refused', () => {
  assert.ok(web.EMPTY_OFFER_DETAILS.cancellationTerms.length > 20);
  assert.equal(web.validateOfferDetails({ ...web.EMPTY_OFFER_DETAILS, hotelStars: '6' }).error, 'Yıldız 1 ile 5 arasında olmalı ya da boş kalmalı.');
  const { body } = web.validateOfferDetails({ ...web.EMPTY_OFFER_DETAILS, hotelName: ' Troya  Otel ', paymentMethods: ['HAVALE'] });
  assert.equal(body.hotelName, 'Troya Otel');
  assert.equal(body.transportCompany, null);
  assert.deepEqual(body.paymentMethods, ['HAVALE']);
});

test('D152 catalogue hotel: pick fills name, stars and id, typed names send no id', () => {
  const d = web.pickHotel({ ...web.EMPTY_OFFER_DETAILS }, { id: '11111111-2222-3333-4444-555555555555', name: 'Kordon Otel', city: 'Çanakkale', starRating: 4 });
  assert.equal(d.hotelName, 'Kordon Otel');
  assert.equal(d.hotelStars, '4');
  assert.equal(web.validateOfferDetails(d).body.hotelId, d.hotelId);
  assert.equal(web.validateOfferDetails({ ...d, hotelId: '' }).body.hotelId, null);
  assert.equal(web.validateOfferDetails({ ...d, hotelName: '' }).body.hotelId, null);
  assert.equal(web.offerHotelPath({ hotelId: d.hotelId }), `/hotels/${d.hotelId}`);
  assert.equal(web.offerHotelPath({ hotelId: null }), null);
  // hog 01.01: a group of 44 (22 rooms) is beyond the public search (10 rooms, 20 adults): city and dates only
  assert.equal(web.catalogueSearchPath('Çanakkale', '2027-02-10', '2027-02-12', 22, 44), '/api/hotels/search?city=%C3%87anakkale&checkIn=2027-02-10&checkOut=2027-02-12');
  assert.match(web.catalogueSearchPath('Çanakkale', '2027-02-10', '2027-02-12', 10, 20), /rooms=10&adults=20/);
  assert.equal(web.beyondPublicSearch(10, 21), true);
  assert.equal(app.catalogueSearchPath('Çanakkale', '2027-02-10', '2027-02-12', 22, 44), web.catalogueSearchPath('Çanakkale', '2027-02-10', '2027-02-12', 22, 44));
  assert.doesNotMatch(web.catalogueSearchPath('Çanakkale', '', '', 0, 0), /checkIn/);
  assert.equal(web.filterCatalogue([{ id: 'a', name: 'İZMİR Palas', city: 'İzmir', starRating: 3 }], 'izmir').length, 1);
});

test('D152 term days: counted back from departure, warnings against today, validity and deposit', () => {
  assert.equal(web.termDay('Gidişten 30 gün öncesine kadar ücretsiz iptal.', '2027-02-10'), '2027-01-11');
  assert.equal(web.termDay('Kapora son gün 15.01.2027.', '2027-02-10'), '2027-01-15');
  assert.equal(web.termDay(web.OFFER_DEFAULT_TEXTS.cancellationTerms, '2027-02-10'), null);
  const late = web.termDateWarnings({ cancellationTerms: '30 gün öncesine kadar ücretsiz', paymentTerms: '' }, '2027-01-20', '2027-01-05', '2027-01-01');
  assert.match(late.cancellationTerms, /geçti/);
  const beforeValidity = web.termDateWarnings({ cancellationTerms: '30 gün öncesine kadar', paymentTerms: '' }, '2027-02-10', '2027-01-15', '2027-01-01');
  assert.match(beforeValidity.cancellationTerms, /11\.01\.2027/);
  const deposit = web.termDateWarnings({ cancellationTerms: '30 gün öncesine kadar', paymentTerms: 'Kapora son gün 15.01.2027' }, '2027-02-10', '2027-01-05', '2027-01-01');
  assert.equal(deposit.cancellationTerms, undefined);
  assert.match(deposit.paymentTerms, /sonra/);
  assert.deepEqual(web.termDateWarnings({ cancellationTerms: '20 gün öncesine kadar', paymentTerms: 'Kapora 10.01.2027' }, '2027-02-10', '2027-01-05', '2027-01-01'), {});
  assert.deepEqual(app.termDateWarnings({ cancellationTerms: '30 gün öncesine kadar', paymentTerms: '' }, '2027-02-10', '2027-01-15', '2027-01-01'), beforeValidity);
});

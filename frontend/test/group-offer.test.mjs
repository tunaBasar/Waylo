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

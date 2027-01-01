import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// org-application.ts imports the api client and partner types: stub the first, drop the (type only) second.
const source = (await readFile(new URL('../src/lib/org-application.ts', import.meta.url), 'utf8'))
  .replace(/^import \{ api \} from '\.\/api';$/m, 'const api = {};')
  .replace(/^import type .*$/m, '');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const A = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const owner = [{ role: 'ORGANIZATION_OWNER', scopeType: 'ORGANIZATION', scopeId: 'o' }];
const m = (over = {}) => ({
  membershipId: 'm', organizationId: 'o1', organizationName: 'Kaya', organizationStatus: 'PENDING',
  organizationBusinessType: 'HOTEL', organizationLegalType: 'COMPANY', status: 'ACTIVE', roles: owner,
  contactName: null, contactTitle: null, contactPhone: null, submittedAt: null, ...over,
});
const filled = { contactName: 'Ayşe Kaya', contactTitle: 'Müdür', contactPhone: '+90 532 000 00 00' };

test('only hotels get the facility step', () => {
  assert.deepEqual(A.stepsFor('HOTEL'), ['type', 'company', 'facility', 'documents', 'summary']);
  assert.deepEqual(A.stepsFor('CAR_RENTAL'), ['type', 'company', 'documents', 'summary']);
  assert.deepEqual(A.stepsFor('BUS'), ['type', 'company', 'documents', 'summary']);
  assert.deepEqual(A.stepsFor(null), ['type', 'company', 'documents', 'summary']);
});

test('next and previous step skip the facility step for non-hotels and clamp at the ends', () => {
  assert.equal(A.nextStep('HOTEL', 'company'), 'facility');
  assert.equal(A.nextStep('BUS', 'company'), 'documents');
  assert.equal(A.nextStep('BUS', 'summary'), 'summary');
  assert.equal(A.previousStep('HOTEL', 'documents'), 'facility');
  assert.equal(A.previousStep('CAR_RENTAL', 'documents'), 'company');
  assert.equal(A.previousStep('BUS', 'type'), 'type');
});

test('document lists per business and legal type', () => {
  assert.deepEqual(A.wizardDocDefs('BUS', 'COMPANY').map(d => d.type), ['TRANSPORT_AUTHORIZATION', 'TAX_CERTIFICATE']);
  assert.deepEqual(A.wizardDocDefs('CAR_RENTAL', 'COMPANY').map(d => d.type), ['RENTAL_AUTHORIZATION', 'TAX_CERTIFICATE']);
  assert.deepEqual(A.wizardDocDefs('CAR_RENTAL', 'INDIVIDUAL').map(d => d.type), ['IDENTITY_DOCUMENT']);
  const tax = A.wizardDocDefs('BUS', 'COMPANY').find(d => d.type === 'TAX_CERTIFICATE');
  assert.equal(tax.needsDate, false);
  assert.equal(A.wizardDocDefs('BUS', 'COMPANY')[0].needsDate, true);
});

test('docStateOf ignores vehicle and bus rows and prefers approved, then pending, then rejected', () => {
  const rows = [
    { type: 'TAX_CERTIFICATE', status: 'REJECTED', rejectReason: 'Okunmuyor' },
    { type: 'TAX_CERTIFICATE', status: 'PENDING', rejectReason: null, busId: 'b1' },
    { type: 'VEHICLE_REGISTRATION', status: 'APPROVED', rejectReason: null },
  ];
  assert.deepEqual(A.docStateOf('TAX_CERTIFICATE', rows), { state: 'REJECTED', rejectReason: 'Okunmuyor' });
  assert.equal(A.docStateOf('TRANSPORT_AUTHORIZATION', rows).state, 'MISSING');
  rows.push({ type: 'TAX_CERTIFICATE', status: 'PENDING', rejectReason: null });
  assert.equal(A.docStateOf('TAX_CERTIFICATE', rows).state, 'PENDING');
  rows.push({ type: 'TAX_CERTIFICATE', status: 'APPROVED', rejectReason: null });
  assert.equal(A.docStateOf('TAX_CERTIFICATE', rows).state, 'APPROVED');
});

test('documentsUploaded needs every document uploaded and none rejected, missing or expired', () => {
  assert.equal(A.documentsUploaded(['PENDING', 'APPROVED']), true);
  assert.equal(A.documentsUploaded(['PENDING', 'MISSING']), false);
  assert.equal(A.documentsUploaded(['REJECTED']), false);
  assert.equal(A.documentsUploaded(['EXPIRED']), false);
  assert.equal(A.documentsUploaded([]), false);
});

test('validateCompany mirrors the backend rules', () => {
  const ok = { name: 'Kaya Otelcilik', legalType: 'COMPANY', ...filled };
  assert.deepEqual(A.validateCompany(ok, 'HOTEL'), {});
  assert.ok(A.validateCompany({ ...ok, name: ' ' }, 'HOTEL').name);
  assert.ok(A.validateCompany({ ...ok, contactName: '' }, 'HOTEL').contactName);
  assert.ok(A.validateCompany({ ...ok, contactTitle: 'x'.repeat(81) }, 'HOTEL').contactTitle);
  assert.ok(A.validateCompany({ ...ok, contactPhone: '12345' }, 'HOTEL').contactPhone);
  assert.ok(A.validateCompany({ ...ok, contactPhone: 'abc 123 456 789' }, 'HOTEL').contactPhone);
  assert.deepEqual(A.validateCompany({ ...ok, contactPhone: '(0532) 000-00 00' }, 'HOTEL'), {});
  assert.ok(A.validateCompany({ ...ok, legalType: 'INDIVIDUAL' }, 'BUS').legalType);
  assert.deepEqual(A.validateCompany({ ...ok, legalType: 'INDIVIDUAL' }, 'CAR_RENTAL'), {});
});

test('validateFacility requires name, city, address and 1-5 stars', () => {
  assert.deepEqual(A.validateFacility({ name: 'Kaya', city: 'Antalya', address: 'Sk 1', starRating: 4 }), {});
  assert.deepEqual(A.validateFacility({ name: 'Ramazan Pansiyon', city: 'Muğla', address: 'Datça', starRating: 0 }), {});
  assert.equal(A.STAR_OPTIONS[0].value, 0);
  assert.equal(A.EMPTY_FACILITY.starRating, 0);
  const errors = A.validateFacility({ name: '', city: ' ', address: '', starRating: 6 });
  assert.deepEqual(Object.keys(errors).sort(), ['address', 'city', 'name', 'starRating']);
});

test('applicationView picks the draft first, then submitted, then active, else new', () => {
  assert.equal(A.applicationView([]).kind, 'new');
  const draft = m({ organizationId: 'd' });
  const submitted = m({ organizationId: 's', submittedAt: '2026-12-01T10:00:00Z' });
  const active = m({ organizationId: 'a', organizationStatus: 'ACTIVE', submittedAt: '2026-11-01T10:00:00Z' });
  assert.equal(A.applicationView([active, submitted, draft]).membership.organizationId, 'd');
  assert.equal(A.applicationView([active, submitted]).kind, 'submitted');
  assert.equal(A.applicationView([active]).kind, 'active');
  // a member who is not the owner never resumes someone else's application
  assert.equal(A.applicationView([m({ roles: [{ role: 'HOTEL_STAFF', scopeType: 'HOTEL', scopeId: 'h' }] })]).kind, 'new');
});

test('resumeStep opens the first incomplete step', () => {
  const hotel = m();
  assert.equal(A.resumeStep(hotel, { hotelCount: 0, documentStates: ['MISSING'] }), 'company');
  assert.equal(A.resumeStep({ ...hotel, ...filled }, { hotelCount: 0, documentStates: ['MISSING'] }), 'facility');
  assert.equal(A.resumeStep({ ...hotel, ...filled }, { hotelCount: 1, documentStates: ['PENDING', 'MISSING'] }), 'documents');
  assert.equal(A.resumeStep({ ...hotel, ...filled }, { hotelCount: 1, documentStates: ['PENDING', 'APPROVED'] }), 'summary');
  const bus = m({ organizationBusinessType: 'BUS', ...filled });
  assert.equal(A.resumeStep(bus, { hotelCount: 0, documentStates: ['MISSING', 'MISSING'] }), 'documents');
});

test('application banner texts and dates use Istanbul time', () => {
  assert.equal(A.applicationBanner({ organizationStatus: 'ACTIVE', submittedAt: null }), null);
  const draft = A.applicationBanner({ organizationStatus: 'PENDING', submittedAt: null });
  assert.equal(draft.action, 'Başvurunuzu tamamlayın');
  assert.equal(draft.href, '/isletme/basvuru');
  const sent = A.applicationBanner({ organizationStatus: 'PENDING', submittedAt: '2026-12-01T21:30:00Z' });
  assert.equal(sent.text, 'Başvurunuz inceleniyor, gönderildi 02.12.2026');
  assert.equal(sent.href, '/partner/support');
  assert.equal(sent.action, "Waylo'ya yazın");
  assert.equal(A.formatSubmittedDateTime('2026-12-01T21:30:00Z'), '02.12.2026 00:30');
  assert.equal(A.submissionLabel(null), 'Taslak');
  assert.equal(A.submissionLabel('2026-12-01T10:05:00Z'), 'Başvuru gönderildi 01.12.2026 13:05');
});

test('a returned application shows the reason and a suspended one its reason (contract 5.2)', () => {
  const returned = A.applicationBanner({ organizationStatus: 'PENDING', submittedAt: null, statusReason: ' Vergi levhası okunmuyor ' });
  assert.equal(returned.text, 'Başvurunuz geri çevrildi: Vergi levhası okunmuyor. Düzeltip yeniden gönderebilirsiniz.');
  assert.equal(returned.href, '/isletme/basvuru');
  const resent = A.applicationBanner({ organizationStatus: 'PENDING', submittedAt: '2026-12-01T21:30:00Z', statusReason: 'Eski neden' });
  assert.equal(resent.text, 'Başvurunuz inceleniyor, gönderildi 02.12.2026');
  assert.equal(resent.href, '/partner/support');
  assert.equal(resent.action, "Waylo'ya yazın");
  assert.equal(A.applicationBanner({ organizationStatus: 'SUSPENDED', submittedAt: null, statusReason: 'Sahte belge' }).text,
    'İşletmeniz askıya alındı: Sahte belge');
  assert.equal(A.applicationBanner({ organizationStatus: 'SUSPENDED', submittedAt: null }).text, 'İşletmeniz askıya alındı.');
});

test('applicationBody trims and the landing content covers the three types', () => {
  const body = A.applicationBody({ name: ' Kaya ', legalType: 'COMPANY', contactName: ' A ', contactTitle: ' B ', contactPhone: ' +90 532 000 00 00 ' });
  assert.deepEqual(body, { name: 'Kaya', legalType: 'COMPANY', contactName: 'A', contactTitle: 'B', contactPhone: '+90 532 000 00 00' });
  assert.deepEqual(A.BUSINESS_TYPE_INFO.map(t => t.type), ['HOTEL', 'CAR_RENTAL', 'BUS', 'TRAVEL_AGENCY']);
  assert.equal(A.APPROVAL_SEQUENCE.length, 4);
  assert.deepEqual(A.APPROVAL_SEQUENCE.map(s => s.title), ['Başvuru', 'Belgeler', 'Waylo incelemesi', 'Satışa açılış']);
  assert.equal(A.BUSINESS_TYPE_LABEL.BUS, 'Otobüs firması');
});

// ---- PERSONA-FIXES 11.3 and 11.5 ----

test('a submitted application links to the partner support page "Waylo\'ya yazın"', () => {
  const sent = A.applicationBanner({ organizationStatus: 'PENDING', submittedAt: '2026-12-01T21:30:00Z' });
  assert.equal(sent.href, '/partner/support');
  assert.equal(sent.action, "Waylo'ya yazın");
  assert.equal(A.applicationBanner({ organizationStatus: 'PENDING', submittedAt: null }).href, '/isletme/basvuru');
});

test('the private listing notice shows only for car rental + Şahıs and a closed gate', () => {
  assert.equal(A.showIndividualClosedNotice('CAR_RENTAL', 'INDIVIDUAL', false), true);
  assert.equal(A.showIndividualClosedNotice('CAR_RENTAL', 'INDIVIDUAL', true), false);
  assert.equal(A.showIndividualClosedNotice('CAR_RENTAL', 'INDIVIDUAL', null), false); // unknown: no guess
  assert.equal(A.showIndividualClosedNotice('CAR_RENTAL', 'COMPANY', false), false);
  assert.equal(A.showIndividualClosedNotice('HOTEL', 'INDIVIDUAL', false), false);
  assert.equal(A.showIndividualClosedNotice(null, 'INDIVIDUAL', false), false);
  assert.equal(A.INDIVIDUAL_CLOSED_NOTICE,
    'Şahıs araç ilanları yasal düzenleme tamamlanana kadar satışa kapalı. Şimdi başvurursanız aracınız açılış gününe kadar müşterilere gösterilmez.');
});

test('documents are listed per kind of business and per legal form', () => {
  const car = A.documentGroups('CAR_RENTAL');
  assert.equal(car.length, 2);
  assert.deepEqual(car[0].documents, ['Araç kiralama yetki belgesi', 'Vergi levhası']);
  assert.match(car[1].title, /^Şahıs/);
  assert.deepEqual(car[1].documents, ['Kimlik belgesi']);
  assert.equal(A.documentGroups('HOTEL').length, 1);
  assert.deepEqual(A.documentGroups('BUS')[0].documents, ['Yetki belgesi (D1)', 'Vergi levhası']);
});

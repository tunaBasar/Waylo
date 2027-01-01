import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// lib/tours.ts without its './api' import (DECISIONS-3112 8): pure rules of the tour screens.
const stub = "class ApiError extends Error { constructor(m, s, c) { super(m); this.status = s; this.code = c; } }\nconst api = {};\n";
const source = (await readFile(new URL('../src/lib/tours.ts', import.meta.url), 'utf8')).replace(/import \{[^}]+\} from '\.\/api';\n?/, '');
const { outputText } = ts.transpileModule(stub + source + '\nexport { ApiError };',
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const DEP = '2027-06-10';
const TODAY = '2027-01-05';
const t = (over) => ({ ...m.EMPTY_TRAVELLER, firstName: 'Ayşe', lastName: 'Yılmaz', identityNumber: '10000000146', birthDate: '1980-01-01', ...over });

test('ageOn counts full years on the departure day; 18 on the day is an adult', () => {
  assert.equal(m.ageOn('2009-06-10', DEP), 18);
  assert.equal(m.ageOn('2009-06-11', DEP), 17);
  assert.equal(m.needsGuardian('2009-06-11', DEP), true);
  assert.equal(m.needsGuardian('2009-06-10', DEP), false);
});

test('partyTotal: child price up to childMaxAge, adults otherwise, single rooms added (same as the server)', () => {
  const price = { priceAdult: 10000, priceChild: 6000, childMaxAge: 11, singleSupplement: 2500 };
  assert.equal(m.partyTotal(price, ['1980-01-01', '2019-01-01'], DEP, 1), 18500);
  assert.equal(m.partyTotal({ ...price, priceChild: null }, ['2019-01-01'], DEP, 0), 10000);
  assert.equal(m.partyTotal(m.departurePrice(price, { priceAdult: 9000, priceChild: null }), ['1980-01-01'], DEP, 0), 9000);
});

test('validateTravellers: a minor needs a guardian name and phone, or an adult of the purchase and a phone', () => {
  const alone = m.validateTravellers([t({ birthDate: '2012-03-01' })], DEP, TODAY, { minAge: null, maxAge: null });
  assert.ok(alone[0].guardianName);
  assert.ok(alone[0].guardianPhone);
  const withAdult = m.validateTravellers([t({}), t({ identityNumber: '11111111110', birthDate: '2012-03-01', guardianOf: 1, guardianPhone: '+905320000000' })],
    DEP, TODAY, { minAge: null, maxAge: null });
  assert.deepEqual(withAdult, [{}, {}]);
  const badGuardian = m.validateTravellers([t({ birthDate: '2012-03-01', guardianOf: 1, guardianPhone: '+905320000000' })], DEP, TODAY, { minAge: null, maxAge: null });
  assert.ok(badGuardian[0].guardianOf);
});

test('validateTravellers: impossible birth dates and age limits', () => {
  assert.ok(m.validateTravellers([t({ birthDate: '2028-01-01' })], DEP, TODAY, { minAge: null, maxAge: null })[0].birthDate);
  assert.ok(m.validateTravellers([t({ birthDate: '' })], DEP, TODAY, { minAge: null, maxAge: null })[0].birthDate);
  assert.ok(m.validateTravellers([t({ birthDate: '2021-01-01', guardianName: 'Veli', guardianPhone: '+905320000000' })], DEP, TODAY, { minAge: 7, maxAge: null })[0].birthDate);
});

test('tourOrderRequest builds one TOUR item; a chosen guardian sends no name', () => {
  const body = m.tourOrderRequest('d1', [t({}), t({ birthDate: '2012-03-01', guardianOf: 1, guardianName: 'x', guardianPhone: ' +905320000000 ' })], 0,
    { phone: ' +905320000000 ', email: 'a@b.co ' });
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].vertical, 'TOUR');
  assert.equal(body.items[0].tour.departureId, 'd1');
  assert.equal(body.items[0].tour.travellers[1].guardianName, null);
  assert.equal(body.items[0].tour.travellers[1].guardianOf, 1);
  assert.equal(body.items[0].contactEmail, 'a@b.co');
  assert.equal('promoCode' in body, false);
});

test('server errors become Turkish texts with the passenger number', () => {
  const e = new m.ApiError('Item 0: Passenger 2: a traveller under 18 needs a guardian phone', 422, 'GUARDIAN_REQUIRED');
  assert.equal(m.tourErrorText(e, 'x'), `2. katılımcı: ${m.TOUR_ERROR_TEXT.GUARDIAN_REQUIRED}`);
  assert.equal(m.tourErrorText(new m.ApiError('nope', 409, 'TOUR_SOLD_OUT'), 'x'), m.TOUR_ERROR_TEXT.TOUR_SOLD_OUT);
  assert.equal(m.tourErrorText(new Error('boom'), 'Yedek'), 'Yedek');
});

test('labels and texts', () => {
  assert.equal(m.durationText(3, 2), '3 gün, 2 gece');
  assert.equal(m.durationText(1, 0), '1 gün');
  assert.equal(m.formatDate('2027-06-10'), '10.06.2027');
  assert.match(m.cancelTermsText(7), /7 gün öncesine kadar ücretsiz iptal/);
  assert.match(m.cancelTermsText(null), /30 gün öncesine kadar ücretsiz iptal/);
  assert.deepEqual(m.validateTour({ title: 'Kapadokya', summary: 'İki gün Kapadokya turu', departureCity: 'İstanbul', places: [], days: 2, nights: 1,
    plan: [], included: [], excluded: [], meetingPoint: null, languages: null, minAge: null, maxAge: null, accessibilityNote: null,
    freeCancelDays: 30, priceAdult: 1000, priceChild: null, childMaxAge: null, singleSupplement: null, description: null }), {});
  const base = { title: 'Kapadokya', summary: 'İki gün Kapadokya turu', departureCity: 'İstanbul', places: [], days: 2, nights: 1,
    plan: [], included: [], excluded: [], meetingPoint: null, languages: null, minAge: null, maxAge: null, accessibilityNote: null,
    priceAdult: 1000, priceChild: null, childMaxAge: null, singleSupplement: null, description: null };
  // Paket Tur Sözleşmeleri Yönetmeliği m.16: 1 to 30 days, no tour without free cancellation
  for (const bad of [null, 0, 31]) assert.ok(m.validateTour({ ...base, freeCancelDays: bad }).freeCancelDays, String(bad));
});

test('cart item of a tour: flat request, display fields, cancel line by date or by days (DECISIONS-3112 8.3)', () => {
  const tour = { id: 'tour1', title: 'Kapadokya', agencyName: 'Ege Tur', tursabNumber: '12345', freeCancelDays: 7, currency: 'TRY' };
  const dep = { id: 'd1', date: DEP, time: '08:30:00', freeCancelUntil: '2027-06-03', minPeople: 20 };
  const c = m.tourCartItem(tour, dep, [t({ identityNumber: '10000000146 ' })], 1, { phone: ' +905320000000 ', email: 'a@b.test' }, 4500);
  assert.equal(c.vertical, 'TOUR');
  assert.equal(c.place, 'Ege Tur');
  assert.equal(c.request.departureId, 'd1');
  assert.equal(c.request.contactPhone, '+905320000000');
  assert.equal(c.request.travellers[0].identityNumber, '10000000146');
  assert.deepEqual(c.tour, { tourId: 'tour1', departureAt: '2027-06-10T08:30', travellers: 1, freeCancelUntil: '2027-06-03', freeCancelDays: 7, tursabNumber: '12345', minPeople: 20 });
  const tr = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k]));
  assert.equal(m.freeCancelLabel(tr, '2027-06-03', 7), '03.06.2027 gün sonuna kadar ücretsiz iptal. Sonrasında siz iptal ederseniz iade yapılmaz. Öngöremediğiniz zorunlu bir durumda destek sayfasından yazın (Yönetmelik m.16/4).');
  assert.equal(m.freeCancelLabel(tr, null, 7), 'Kalkıştan 7 gün öncesinin sonuna kadar ücretsiz iptal. Sonrasında siz iptal ederseniz iade yapılmaz. Öngöremediğiniz zorunlu bir durumda destek sayfasından yazın (Yönetmelik m.16/4).');
  assert.equal(m.travellerNamesText([{ firstName: 'Ayşe', lastName: 'Yılmaz' }, { firstName: 'Can', lastName: '' }]), 'Ayşe Yılmaz, Can');
  assert.equal(m.travellerNamesText(null), '');
  assert.ok(m.TOUR_ERROR_TEXT.CART_ITEM_EXPIRED);
  assert.ok(m.TOUR_KVKK_NOTE.includes('acenteye'));
});

test('tour order lines: agency with TÜRSAB, Istanbul times, party, agency cancel note; unknown facts left out', () => {
  const l = m.tourOrderLines({ agencyName: 'Ege Tur', tursabNumber: '1234', pickupAt: '2027-05-01T06:30:00Z', returnAt: null, adults: 2, childrenCount: 1 });
  assert.equal(l[0], 'Düzenleyen acente: Ege Tur, TÜRSAB belge no 1234');
  assert.equal(l[1], 'Kalkış: 01.05.2027 09:30');
  assert.equal(l[2], 'Katılımcılar: 2 yetişkin, 1 çocuk');
  assert.equal(l.at(-1), m.AGENCY_CANCEL_NOTE);
  assert.deepEqual(m.tourOrderLines({}), [m.AGENCY_CANCEL_NOTE]);
  const n = m.tourOrderLines({ tourMeetingPoint: 'Taksim Meydanı', adults: 1, childrenCount: 1,
    tourTravellers: [{ name: 'Ayşe Yılmaz', type: 'ADULT' }, { name: 'Can Yılmaz', type: 'CHILD' }] });
  assert.equal(n[0], 'Buluşma noktası: Taksim Meydanı');
  assert.equal(m.tourOrderLines({ pickupAt: '2027-05-01T09:30:00' })[0], 'Kalkış: 01.05.2027 09:30'); // Istanbul local, no offset
  assert.equal(n[1], 'Katılımcılar: Ayşe Yılmaz (yetişkin), Can Yılmaz (çocuk)');
});

test('freeCancelLabel: a passed free cancellation day is not shown as a promise (live 31.12)', () => {
  const t = (x, v) => x.replace(/\{(\w+)\}/g, (a, k) => (v && k in v ? String(v[k]) : a));
  assert.equal(m.freeCancelLabel(t, '2026-12-30', 30, '2026-12-31'), 'Bu kalkış için ücretsiz iptal süresi doldu. Siz iptal ederseniz iade yapılmaz. Öngöremediğiniz zorunlu bir durumda destek sayfasından yazın (Yönetmelik m.16/4).');
  assert.match(m.freeCancelLabel(t, '2026-12-31', 30, '2026-12-31'), /^31\.12\.2026 gün sonuna kadar/);
  assert.equal(m.istanbulToday(new Date('2026-12-31T21:30:00Z')), '2027-01-01');
});

test('tour return is a day, not 23:59 (live 31.12)', () => {
  const l = m.tourOrderLines({ returnAt: '2027-01-30T23:59:00' });
  assert.equal(l[0], 'Dönüş: 30.01.2027');
});

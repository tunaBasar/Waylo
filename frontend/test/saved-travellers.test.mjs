import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// src/lib/travellers.ts has no imports: transpile it on its own (same helpers as the app, D114).
const source = await readFile(new URL('../src/lib/travellers.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

/** Valid TCKN from nine digits (same generator as the Java tests of crm-service and package-booking). */
function tckn(nine) {
  const d = nine.split('').map(Number);
  d[9] = ((((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10) + 10) % 10;
  d[10] = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return d.join('');
}

const t = (o = {}) => ({
  id: 't1', firstName: 'Ayşe', lastName: 'Yılmaz', gender: 'FEMALE', birthDate: '1990-05-01', nationality: 'TR',
  identityType: 'TCKN', identityNumber: '10000000146', maskedIdentity: '*******0146', passportCountry: null, passportExpiry: null,
  lastUsedAt: null, ...o,
});
const busCard = () => ({ seatNo: 3, firstName: '', lastName: '', gender: 'MALE', disabled: false, identityType: 'TCKN', identityNumber: '', nationality: '', nationalityQuery: '' });

test('ageOn: full years on the given day', () => {
  assert.equal(m.ageOn('1990-05-01', '2026-12-14'), 36);
  assert.equal(m.ageOn('2018-12-15', '2026-12-14'), 7);
  assert.equal(m.ageOn('2018-12-14', '2026-12-14'), 8);
  assert.equal(m.ageOn(null, '2026-12-14'), null);
  assert.equal(m.ageOn('2030-01-01', '2026-12-14'), null);
});

test('type fit: infant under 2, child 2-17, adult 18+ (D119), on the travel date', () => {
  assert.deepEqual([0, 1, 2, 11, 12, 17, 18].map(m.typeOfAge), ['INFANT', 'INFANT', 'CHILD', 'CHILD', 'CHILD', 'CHILD', 'ADULT']);
  assert.equal(m.fitsType(t({ birthDate: '2011-06-01' }), 'CHILD', '2026-12-20'), true);
  assert.equal(m.fitsType(t({ birthDate: '2008-12-20' }), 'CHILD', '2026-12-20'), false);
  assert.equal(m.fitsType(t({ birthDate: '2016-06-01' }), 'CHILD', '2026-12-20'), true);
  assert.equal(m.fitsType(t({ birthDate: '2016-06-01' }), 'INFANT', '2026-12-20'), false);
  assert.equal(m.fitsType(t({ birthDate: '2025-01-10' }), 'INFANT', '2026-12-20'), true);
  assert.equal(m.fitsType(t({ birthDate: '2024-12-18' }), 'INFANT', '2026-12-20'), false);
  assert.equal(m.fitsType(t({ birthDate: null }), 'CHILD', '2026-12-20'), false);
  assert.equal(m.fitsType(t({ birthDate: null }), 'ADULT', '2026-12-20'), true);
});

test('age line of the list', () => {
  assert.equal(m.ageLine(t({ birthDate: '1992-01-01' }), '2026-12-14'), 'Yetişkin · 34 yaş');
  assert.equal(m.ageLine(t({ birthDate: '2018-01-01' }), '2026-12-14'), 'Çocuk · 8 yaş');
  assert.equal(m.ageLine(t({ birthDate: null }), '2026-12-14'), null);
});

test('mask and TCKN checksum use the backend vectors', () => {
  assert.equal(m.maskIdentity('TCKN', '10000000146'), '*******0146');
  assert.equal(m.maskIdentity('PASSPORT', 'AB12345678'), '****5678');
  assert.equal(m.maskIdentity(null, null), null);
  const ok = tckn('123456789');
  assert.equal(m.isValidTckn(ok), true);
  assert.equal(m.isValidTckn('10000000146'), true);
  assert.equal(m.isValidTckn(ok.slice(0, 10) + String((Number(ok[10]) + 1) % 10)), false);
  assert.equal(m.isValidTckn(tckn('023456789')), false);
  assert.equal(m.isValidTckn(ok.slice(1)), false);
});

test('duplicate key folds case, spaces and Turkish i', () => {
  assert.equal(m.duplicateKey({ firstName: ' İPEK ', lastName: 'ışık', birthDate: '2000-01-01' }), m.duplicateKey({ firstName: 'ipek', lastName: 'IŞIK', birthDate: '2000-01-01' }));
  assert.notEqual(m.duplicateKey({ firstName: 'Ali', lastName: 'Veli', birthDate: '2000-01-01' }), m.duplicateKey({ firstName: 'Ali', lastName: 'Veli', birthDate: '2000-01-02' }));
});

test('traveller to card fields; a chip fills only the card keys and never the locked bus gender', () => {
  assert.deepEqual(m.travellerToCardFields(t()), {
    firstName: 'Ayşe', lastName: 'Yılmaz', gender: 'FEMALE', birthDate: '1990-05-01', identityType: 'TCKN', identityNumber: '10000000146', nationality: '',
  });
  const p = m.travellerToCardFields(t({ identityType: 'PASSPORT', identityNumber: 'AB123456', nationality: 'DE', passportCountry: 'DE', passportExpiry: '2030-01-01' }));
  assert.equal(p.passportNumber, 'AB123456');
  assert.equal(p.passportExpiry, '2030-01-01');
  assert.deepEqual(m.fillCard(busCard(), t(), ['gender']), { firstName: 'Ayşe', lastName: 'Yılmaz', identityType: 'TCKN', identityNumber: '10000000146', nationality: '' });
  const duffel = { firstName: '', lastName: '', gender: '', birthDate: '', passportNumber: '', passportCountry: '', passportExpiry: '' };
  assert.deepEqual(m.fillCard(duffel, t()), { firstName: 'Ayşe', lastName: 'Yılmaz', gender: 'FEMALE', birthDate: '1990-05-01' });
});

test('changed detection and after-order actions', () => {
  const filled = { ...busCard(), ...m.fillCard(busCard(), t(), ['gender']) };
  assert.equal(m.cardChanged(filled, t(), ['gender']), false);
  assert.equal(m.cardChanged({ ...filled, lastName: 'Demir' }, t(), ['gender']), true);
  const plain = { ...busCard(), firstName: 'Ali', lastName: 'Veli', identityNumber: tckn('123456789') };
  assert.equal(m.afterOrderAction(plain, null, false).kind, 'none');
  assert.equal(m.afterOrderAction(plain, null, true).kind, 'save');
  assert.deepEqual(m.afterOrderAction(filled, t(), true, ['gender']), { kind: 'used', id: 't1' });
  assert.deepEqual(m.afterOrderAction({ ...filled, lastName: 'Demir' }, t(), false, ['gender']), { kind: 'used', id: 't1' });
  const upd = m.afterOrderAction({ ...filled, lastName: 'Demir' }, t(), true, ['gender']);
  assert.equal(upd.kind, 'update');
  assert.equal(upd.input.birthDate, '1990-05-01'); // kept from the saved traveller: the bus card has no birth date
});

test('card to traveller input: bus TCKN card, incomplete bus passport', () => {
  const i = m.cardToTravellerInput({ ...busCard(), firstName: 'Ali', lastName: 'Veli', identityNumber: tckn('123456789') });
  assert.equal(i.identityType, 'TCKN');
  assert.equal(i.birthDate, null);
  assert.equal(i.gender, 'MALE');
  const pp = m.cardToTravellerInput({ ...busCard(), firstName: 'John', lastName: 'Smith', identityType: 'PASSPORT', identityNumber: 'ab 12345', nationality: 'gb' });
  assert.equal(pp.identityType, null);
  assert.equal(pp.nationality, 'GB');
});

test('dedupe and used elsewhere', () => {
  const a = { kind: 'save', input: { firstName: 'AYŞE', lastName: 'yılmaz', birthDate: '1990-05-01' } };
  const b = { kind: 'save', input: { firstName: 'Can', lastName: 'Demir' } };
  assert.deepEqual(m.dedupeActions([a, b, b, { kind: 'none' }, { kind: 'used', id: 'x' }], [t()]), [b, { kind: 'used', id: 'x' }]);
  assert.deepEqual([...m.usedElsewhere(['a', null, 'b'], 0)], ['b']);
});

test('pending actions are taken once for the bought bus items', () => {
  m.clearPending();
  const req = { tripId: 'tr1', fromSeq: 1, toSeq: 4, passengers: [{ seatNo: 3 }, { seatNo: 4 }] };
  m.setPending(m.busPassengerKey(req, 3), { kind: 'used', id: 't1' });
  m.setPending(m.busPassengerKey(req, 4), { kind: 'none' });
  const items = [{ vertical: 'BUS', request: req }, { vertical: 'HOTEL', request: {} }];
  assert.deepEqual(m.takePending(items), [{ kind: 'used', id: 't1' }]);
  assert.deepEqual(m.takePending(items), []);
});

test('form rules, dates and contract texts', () => {
  assert.deepEqual(m.travellerFormErrors({ firstName: 'Ayşe', lastName: "O'Brien-Öztürk", birthDate: '1990-05-01', identityType: 'TCKN', identityNumber: '10000000146' }, '2026-12-14'), {});
  const e = m.travellerFormErrors({ firstName: 'A1', lastName: '', birthDate: '2026-12-14', identityType: 'PASSPORT', identityNumber: 'AB1', passportCountry: '', passportExpiry: null }, '2026-12-14');
  assert.deepEqual(Object.keys(e).sort(), ['birthDate', 'firstName', 'identityNumber', 'lastName', 'passportCountry', 'passportExpiry']);
  assert.equal(m.trDateToIso('1.5.1990'), '1990-05-01');
  assert.equal(m.trDateToIso('31.02.2020'), null);
  assert.equal(m.isoToTrDate('1990-05-01'), '01.05.1990');
  assert.equal(m.travellerErrorText({ code: 'TRAVELLER_LIMIT' }), 'En fazla 20 yolcu kaydedebilirsiniz.');
  assert.equal(m.travellerErrorText({ code: 'TRAVELLER_EXISTS' }), 'Bu yolcu zaten kayıtlı.');
  assert.equal(m.travellerErrorText(null), 'Yolcu kaydedilemedi.');
  assert.equal(m.EMPTY_TEXT, 'Kayıtlı yolcunuz yok. Sık seyahat ettiğiniz kişileri ekleyin, yolcu bilgilerini tek dokunuşla doldurun.');
  assert.equal(m.CHIPS_TITLE, 'Kayıtlı yolcular');
  assert.equal(m.SAVE_TRAVELLER_TEXT, 'Yolcularıma kaydet');
  assert.equal(m.UPDATE_TRAVELLER_TEXT, 'Kayıtlı yolcuyu güncelle');
  assert.equal(m.DELETE_CONFIRM_TEXT, 'Yolcu silinsin mi?');
});

test('flight cards: child and infant cards offer only fitting travellers; flight pending keys', () => {
  const typeOf = (birth, day) => { const a = m.ageOn(birth, day); return a === null ? null : m.typeOfAge(a); };
  const list = [t({ id: 'ad' }), t({ id: 'ch', birthDate: '2016-06-01' }), t({ id: 'in', birthDate: '2025-06-01' }), t({ id: 'nb', birthDate: null })];
  assert.deepEqual(m.travellersForCard(list, 'ADULT', '2026-12-20', typeOf).map(x => x.id), ['ad', 'ch', 'in', 'nb']);
  assert.deepEqual(m.travellersForCard(list, 'CHILD', '2026-12-20', typeOf).map(x => x.id), ['ch']);
  assert.deepEqual(m.travellersForCard(list, 'INFANT', '2026-12-20', typeOf).map(x => x.id), ['in']);
  assert.equal(m.travellersForCard(null, 'CHILD', '2026-12-20', typeOf), null);
  m.clearPending();
  m.setPending(m.flightPassengerKey('off1', 1), { kind: 'used', id: 't1' });
  assert.deepEqual(m.takePending([{ vertical: 'FLIGHT', request: { offerId: 'off1', flightPassengers: [{}, {}] } }]), [{ kind: 'used', id: 't1' }]);
});

test('sorted by last use, then name', () => {
  const list = [t({ id: 'a', lastName: 'Arslan' }), t({ id: 'b', lastName: 'Çelik', lastUsedAt: '2026-12-01T10:00:00Z' }), t({ id: 'c', lastName: 'Demir', lastUsedAt: '2026-12-10T10:00:00Z' })];
  assert.deepEqual(m.sortTravellers(list).map(x => x.id), ['c', 'b', 'a']);
});

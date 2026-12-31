import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/flight-party.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const h = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const party = (adults, childAges = [], infantAges = []) => ({ adults, childAges, infantAges });

const extrasSrc = await readFile(new URL('../src/lib/flight-extras.ts', import.meta.url), 'utf8');
const x = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(extrasSrc, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);

test('order detail lines show the passenger type', () => {
  assert.deepEqual(x.orderPassengerLines([
    { index: 1, firstName: 'Can', lastName: 'Yılmaz', type: 'CHILD' },
    { index: 0, firstName: 'Ayşe', lastName: 'Yılmaz', type: 'ADULT' },
    { index: 2, firstName: 'Ece', lastName: 'Yılmaz', type: 'INFANT' },
  ]), ['1. yolcu: Ayşe Yılmaz', '2. yolcu: Can Yılmaz · Çocuk', '3. yolcu: Ece Yılmaz · Bebek, kucakta']);
});

test('party validation follows the contract', () => {
  assert.equal(h.partyValid(party(2, [8, 4], [1])), true);
  assert.equal(h.partyValid(party(0)), false);
  assert.equal(h.partyValid(party(2, [5, 5, 5, 5, 5, 5, 5, 5])), false);
  assert.equal(h.partyValid(party(1, [], [0, 1])), false);
  assert.equal(h.partyValid(party(1, [1])), false);
  assert.equal(h.partyValid(party(1, [null])), false);
  assert.equal(h.partyError(party(1, [], [2])), 'Yolcu sayısı veya yaşları geçersiz.');
});

test('steppers stay in bounds', () => {
  assert.deepEqual(h.partyLimits(party(2, [5], [0, 1])), { adults: [2, 8], children: [0, 7], infants: [0, 2] });
  assert.equal(h.setPartyCount(party(2, [], [0, 1]), 'ADULT', 1).adults, 2);
  assert.deepEqual(h.setPartyCount(party(1), 'INFANT', 2).infantAges, [null]);
  assert.deepEqual(h.setPartyCount(party(3, [4]), 'CHILD', 2).childAges, [4, null]);
});

test('texts and query', () => {
  assert.equal(h.partyText(party(2, [8], [1])), '2 yetişkin, 1 çocuk, 1 bebek');
  assert.equal(h.partyForText(party(2, [8], [1])), '2 yetişkin, 1 çocuk, 1 bebek için');
  assert.deepEqual(h.partyQuery(party(2, [8, 4], [1])), { adults: '2', childAges: '8,4', infantAges: '1' });
  assert.deepEqual(h.partyQuery(party(3)), { adults: '3' });
  assert.deepEqual(h.partyFromParams(2, '8,4', '1'), party(2, [8, 4], [1]));
  assert.deepEqual(h.partyFromParams(1, null, '0,1'), party(1));
});

test('age to type on the travel day', () => {
  assert.equal(h.ageToType('2024-12-21', '2026-12-20'), 'INFANT');
  assert.equal(h.ageToType('2024-12-20', '2026-12-20'), 'CHILD');
  assert.equal(h.ageToType('2014-12-20', '2026-12-20'), 'CHILD');
  assert.equal(h.ageToType('2008-12-21', '2026-12-20'), 'CHILD');
  assert.equal(h.ageToType('2008-12-20', '2026-12-20'), 'ADULT');
  assert.equal(h.ageToType('2027-01-01', '2026-12-20'), null);
  assert.equal(h.typedBirthDateError('INFANT', '2018-05-01', '2026-12-20'), 'Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor.');
  assert.equal(h.typedBirthDateError('CHILD', '2018-05-01', '2026-12-20'), null);
  assert.equal(h.typedBirthDateError('CHILD', '', '2026-12-20'), 'Doğum tarihini girin.');
  // D119: a child is 2-17 on the travel day; 12-17 also fits an (INTERNAL) adult card
  assert.equal(h.typedBirthDateError('CHILD', '2011-06-01', '2026-12-20'), null);
  assert.equal(h.typedBirthDateError('CHILD', '2008-12-20', '2026-12-20'), 'Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor.');
  assert.equal(h.typedBirthDateError('ADULT', '2011-06-01', '2026-12-20'), null);
  assert.equal(h.typedBirthDateError('ADULT', '2016-06-01', '2026-12-20'), 'Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor.');
  assert.deepEqual([[1, 'INFANT'], [2, 'CHILD'], [17, 'CHILD'], [18, 'CHILD'], [12, 'ADULT'], [11, 'ADULT']].map(([a, t]) => h.ageFitsType(a, t)), [true, true, true, false, true, false]);
});

test('D119 teens: labels and child ages 2..17', () => {
  assert.equal(h.ADULT_STEPPER_LABEL, 'Yetişkin (18 yaş ve üzeri)');
  assert.equal(h.CHILD_STEPPER_LABEL, 'Çocuk (2-17 yaş)');
  assert.deepEqual(h.CHILD_AGE_OPTIONS, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
  assert.equal(h.partyValid(party(1, [14, 17])), true);
  assert.equal(h.partyValid(party(1, [18])), false);
  assert.equal(h.partyValid(party(1, [11])), true);
});

test('default infantOf and lap choices', () => {
  const types = h.passengerTypes(party(2, [8], [1, 0]));
  assert.deepEqual(types, ['ADULT', 'ADULT', 'CHILD', 'INFANT', 'INFANT']);
  assert.deepEqual(h.seatedIndices(types), [0, 1, 2]);
  assert.deepEqual(h.defaultInfantOf(types, []), [0, 1]);
  assert.deepEqual(h.defaultInfantOf(types, [1, 1]), [1, 0]);
  assert.deepEqual(h.defaultInfantOf(types, [2, null]), [0, 1]);
  assert.deepEqual(h.lapAdultChoices(types, [1, 0], 0), [1]);
  assert.equal(h.typedPassengerTitle(3, 'INFANT'), '4. yolcu · Bebek');
});

test('payload order with type and infantOf', () => {
  const out = h.typedPassengersPayload([{ n: 'inf' }, { n: 'a1' }, { n: 'c' }, { n: 'a2' }], ['INFANT', 'ADULT', 'CHILD', 'ADULT'], [3]);
  assert.deepEqual(out, [{ n: 'a1', type: 'ADULT' }, { n: 'a2', type: 'ADULT' }, { n: 'c', type: 'CHILD' }, { n: 'inf', type: 'INFANT', infantOf: 1 }]);
  assert.equal(h.orderTypeText('INFANT'), 'Bebek, kucakta');
  assert.equal(h.orderTypeText('CHILD'), 'Çocuk');
  assert.equal(h.PARTY_ERROR_MESSAGES.SEAT_NOT_FOR_INFANT, 'Kucaktaki bebek için koltuk seçilmez.');
});

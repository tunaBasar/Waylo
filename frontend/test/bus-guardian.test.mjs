import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/bus-guardian.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const G = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const card = (seatNo, birthDate, extra = {}) => ({ seatNo, birthDate, guardianSeatNo: null, guardianName: '', guardianPhone: '', ...extra });

test('age counts on the departure day, 18th birthday is adult, leap day turns on 1 March', () => {
  assert.equal(G.ageOnDay('2009-07-15', '2027-07-15'), 18);
  assert.equal(G.needsGuardian('2009-07-16', '2027-07-15'), true);
  assert.equal(G.needsGuardian('2008-02-29', '2026-02-28'), true);
  assert.equal(G.needsGuardian('2008-02-29', '2026-03-01'), false);
  assert.equal(G.departureDay('2027-02-03T01:30:00'), '2027-02-03');
});

test('birth date errors: missing, impossible, after departure', () => {
  assert.equal(G.birthDateError('', '2027-01-01'), G.BIRTH_DATE_REQUIRED_TEXT);
  assert.equal(G.birthDateError('2010-02-30', '2027-01-01'), G.BIRTH_DATE_INVALID_TEXT);
  assert.equal(G.birthDateError('2027-01-02', '2027-01-01'), G.BIRTH_DATE_INVALID_TEXT);
  assert.equal(G.birthDateError('1900-01-01', '2027-01-01'), G.BIRTH_DATE_INVALID_TEXT);
  assert.equal(G.birthDateError('1990-05-01', '2027-01-01'), null);
});

test('a minor needs a guardian; an adult of the same purchase only needs the phone', () => {
  const day = '2027-01-01';
  const adult = card(1, '1990-05-01');
  const child = card(2, '2015-06-01');
  assert.deepEqual(Object.keys(G.guardianErrors(child, [adult, child], day)).sort(), ['guardianName', 'guardianPhone']);
  const picked = { ...child, guardianSeatNo: 1, guardianPhone: '0532 111 22 33' };
  assert.deepEqual(G.guardianErrors(picked, [adult, picked], day), {});
  assert.deepEqual(G.guardianPayload(picked, day), { birthDate: '2015-06-01', guardianSeatNo: 1, guardianPhone: '0532 111 22 33' });
  assert.deepEqual(G.guardianPayload(adult, day), { birthDate: '1990-05-01' });
  const otherChild = card(3, '2016-01-01');
  assert.deepEqual(G.guardianCandidates([adult, child, otherChild], 2, day).map(c => c.seatNo), [1]);
  assert.equal(G.guardianErrors({ ...child, guardianSeatNo: 3, guardianPhone: '05321112233' }, [adult, child, otherChild], day).guardianSeatNo, G.GUARDIAN_PICK_TEXT);
});

test('old tickets: no guardian line, unknown age', () => {
  assert.equal(G.guardianLine(null), null);
  assert.equal(G.guardianLine(' Ayşe Yılmaz '), 'Veli: Ayşe Yılmaz');
  assert.equal(G.manifestAgeText(null), 'Bilinmiyor');
  assert.equal(G.manifestAgeText(17), '17');
  assert.equal(G.seatFromPassengerError('Passenger 2 (seat 5): a guardian name is required'), 5);
});

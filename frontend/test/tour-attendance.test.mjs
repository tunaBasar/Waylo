import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = (await readFile(new URL('../src/lib/tour-attendance.ts', import.meta.url), 'utf8')).replace("import { api } from './api';", 'const api = {};');
const m = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);

test('D147: "4 / 6 geldi", a press on the set state clears it, index per purchase', () => {
  assert.equal(m.attendanceCountText({ arrived: 4, noShow: 0, total: 6 }), '4 / 6 geldi');
  assert.equal(m.attendanceCountText({ arrived: 4, noShow: 1, total: 6 }), '4 / 6 geldi, 1 gelmedi');
  assert.equal(m.nextAttendance(null, 'ARRIVED'), 'ARRIVED');
  assert.equal(m.nextAttendance('ARRIVED', 'ARRIVED'), null);
  assert.equal(m.nextAttendance('ARRIVED', 'NO_SHOW'), 'NO_SHOW');
  assert.deepEqual(m.withPassengerIndex([{ holdId: 'a' }, { holdId: 'b' }, { holdId: 'a' }]).map(r => r.passengerIndex), [0, 0, 1]);
});

test('z3: a search without a hit says so, not "no places sold"', () => {
  assert.equal(m.participantsEmptyText(true, 'zzz'), 'Aramanızla eşleşen katılımcı yok.');
  assert.equal(m.participantsEmptyText(false, ''), 'Bu kalkış için henüz satılmış yer yok.');
});

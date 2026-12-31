import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// lib/bus-seat-plan imports './api' and './bus': stub them so only the pure helpers are tested.
let source = await readFile(new URL('../src/lib/bus-seat-plan.ts', import.meta.url), 'utf8');
source = source.replace("import { api } from './api';", 'const api = {};')
  .replace("import { neighborSeat, type Gender, type SeatLayout } from './bus';",
    "type Gender = 'FEMALE' | 'MALE'; type SeatLayout = 'TWO_PLUS_TWO' | 'TWO_PLUS_ONE';\n"
    + "function neighborSeat(layout: SeatLayout, seatNo: number): number | null { const per = layout === 'TWO_PLUS_TWO' ? 4 : 3; const idx = (seatNo - 1) % per; if (layout === 'TWO_PLUS_ONE' && idx === 2) return null; return idx % 2 === 0 ? seatNo + 1 : seatNo - 1; }");
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const S = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const seat = (seatNo, state = 'FREE') => ({ seatNo, state, gender: null, blockId: null, neighbourFree: false });

test('gender is required only when the neighbour is free and not marked together', () => {
  const seats = [seat(1), seat(2), seat(3), seat(4, 'WAYLO_SOLD')];
  assert.equal(S.blockGenderRequired('TWO_PLUS_TWO', seats, 1, [1]), true);
  assert.equal(S.blockGenderRequired('TWO_PLUS_TWO', seats, 1, [1, 2]), false);
  assert.equal(S.blockGenderRequired('TWO_PLUS_TWO', seats, 3, [3]), false);
  assert.equal(S.blockGenderRequired('TWO_PLUS_ONE', [seat(3)], 3, [3]), false);
  assert.deepEqual(S.missingGenders('TWO_PLUS_TWO', seats, [{ seatNo: 1, gender: null }, { seatNo: 3, gender: null }]), [1]);
});

test('only free seats are selectable; Turkish labels and errors', () => {
  assert.equal(S.selectable(seat(1)), true);
  assert.equal(S.selectable(seat(1, 'WAYLO_SOLD')), false);
  assert.equal(S.selectable(seat(1, 'HELD')), false);
  assert.equal(S.MARK_SOLD_TEXT, 'Satıldı olarak işaretle');
  assert.equal(S.SEAT_STATE_LABEL.COMPANY_SOLD, 'Sizin satışınız');
  assert.match(S.seatPlanErrorText('SEAT_TAKEN'), /az önce satıldı/);
  assert.equal(S.seatPlanErrorText('X'), null);
  assert.equal(S.segmentLabel([{ seq: 0, city: 'Ankara', terminalName: 'AŞTİ' }, { seq: 1, city: 'İstanbul', terminalName: null }], 0, 1), 'Ankara AŞTİ - İstanbul');
});

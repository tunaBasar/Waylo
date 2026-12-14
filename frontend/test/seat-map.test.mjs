import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/seat-map.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const h = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const seat = (seatNumber, over = {}) => ({ seatNumber, seatType: 'ECONOMY', price: 1980, available: true, ...over });

test('aisle after the first half of the letters', () => {
  assert.deepEqual(h.splitAisle(['A', 'B', 'C', 'D']), [['A', 'B'], ['C', 'D']]);
  assert.deepEqual(h.splitAisle(['A', 'B', 'C', 'D', 'E', 'F']), [['A', 'B', 'C'], ['D', 'E', 'F']]);
  assert.deepEqual(h.splitAisle(['A', 'C']), [['A'], ['C']]);
});

test('window, middle and aisle come from the position', () => {
  const [l, r] = h.splitAisle(['A', 'B', 'C', 'D', 'E', 'F']);
  assert.deepEqual(['A', 'B', 'C', 'D', 'E', 'F'].map(x => h.seatPosition(x, l, r)), ['window', 'middle', 'aisle', 'aisle', 'middle', 'window']);
});

test('cabins per seat type, ordered by row, gaps kept', () => {
  const cabins = h.buildCabins([
    seat('4B'), seat('3A'), seat('3B'), seat('3C'), seat('3D'), seat('4A'), seat('4D'),
    seat('1A', { seatType: 'BUSINESS', price: 4950 }), seat('1C', { seatType: 'BUSINESS', price: 4950 }), seat('bad'),
  ]);
  assert.deepEqual(cabins.map(c => c.seatType), ['BUSINESS', 'ECONOMY']);
  assert.deepEqual(cabins[0].leftLetters, ['A']);
  assert.deepEqual(cabins[1].rows.map(r => r.row), [3, 4]);
  assert.deepEqual(cabins[1].rows[1].right.map(c => (c ? c.letter : null)), [null, 'D']);
  assert.equal(h.cabinPriceText({ minPrice: 1, maxPrice: 2 }, v => `₺${v}`), '₺1 - ₺2');
});

test('seat states and next passenger', () => {
  const allowed = new Set(['3A', '3B']);
  assert.equal(h.seatState(seat('3A'), 0, ['3A', '3B'], allowed), 'mine');
  assert.equal(h.seatState(seat('3B'), 0, ['3A', '3B'], allowed), 'other');
  assert.equal(h.seatState(seat('5A', { available: false }), 0, ['', ''], allowed), 'occupied');
  assert.equal(h.seatState(seat('6A'), 0, ['', ''], allowed), 'notAllowed');
  assert.equal(h.seatState(seat('3A'), 0, ['', ''], allowed), 'free');
  assert.equal(h.nextPassengerWithoutSeat(['3A', '', ''], 0), 1);
  assert.equal(h.nextPassengerWithoutSeat(['', '3B'], 1), 0);
  assert.equal(h.nextPassengerWithoutSeat(['3A', '3B'], 1), 1);
  assert.deepEqual(h.assignSeat(['3A', '3B'], 1, ''), ['3A', '']);
});

test('accessibility label', () => {
  const [cabin] = h.buildCabins([seat('4A'), seat('4B'), seat('4C'), seat('4D')]);
  assert.equal(h.seatA11yLabel(cabin.rows[0].left[0], '₺1.980', 'free', -1, 1), 'Koltuk 4A, pencere kenarı, ekonomi, ₺1.980, boş');
  assert.equal(h.passengerSeatText(0, ''), '1. yolcu · Otomatik');
});

test('scroll edges of a wide cabin', () => {
  const none = { overflow: false, start: false, end: false };
  assert.deepEqual(h.scrollEdges(300, 360, 0), none);
  assert.deepEqual(h.scrollEdges(360.5, 360, 0), none);
  assert.deepEqual(h.scrollEdges(0, 0, 0), none);
  assert.deepEqual(h.scrollEdges(500, 360, 0), { overflow: true, start: false, end: true });
  assert.deepEqual(h.scrollEdges(500, 360, 70), { overflow: true, start: true, end: true });
  assert.deepEqual(h.scrollEdges(500, 360, 140), { overflow: true, start: true, end: false });
  assert.deepEqual(h.scrollEdges(500, 360, -20), { overflow: true, start: false, end: true });
});

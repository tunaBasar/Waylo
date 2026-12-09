import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/offer-groups.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { groupFlights, groupRooms, oneOfEach } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const flight = (offerId, cabin, totalAmount, extra = {}) => ({
  offerId, supplier: 'INTERNAL', flightNumber: 'WD7353', departureTime: '2026-12-19T08:00', arrivalTime: '2026-12-19T09:10', cabin, totalAmount, ...extra,
});

test('cabins of one flight share a group, cheapest first', () => {
  const groups = groupFlights([flight('b', 'BUSINESS', 4500), flight('e', 'ECONOMY', 1800), flight('x', 'ECONOMY', 900, { flightNumber: 'WD1' })]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].offers.map(o => o.offerId), ['e', 'b']);
  assert.equal(groups[1].offers.length, 1);
});

test('oneOfEach returns the cheapest offer of every flight', () => {
  const picked = oneOfEach([flight('b', 'BUSINESS', 4500), flight('e', 'ECONOMY', 1800), flight('x', 'ECONOMY', 900, { flightNumber: 'WD1' })]);
  assert.deepEqual(picked.map(o => o.offerId), ['e', 'x']);
});

test('room plans of one room type share a card, cards sorted by cheapest plan', () => {
  const room = (roomTypeId, ratePlanId, totalAmount) => ({ roomTypeId, ratePlanId, totalAmount });
  const groups = groupRooms([room('a', 'flex', 2000), room('b', 'non', 1500), room('a', 'non', 1700)]);
  assert.deepEqual(groups.map(g => g.roomTypeId), ['b', 'a']);
  assert.deepEqual(groups[1].offers.map(o => o.ratePlanId), ['non', 'flex']);
});

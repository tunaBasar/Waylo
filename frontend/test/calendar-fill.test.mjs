import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const compile = async p => ts.transpileModule(await readFile(new URL(p, import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const bulkUrl = 'data:text/javascript;base64,' + Buffer.from(await compile('../src/lib/calendar-bulk.ts')).toString('base64');
const m = await import('data:text/javascript;base64,' + Buffer.from((await compile('../src/lib/calendar-fill.ts')).replace("'./calendar-bulk'", `'${bulkUrl}'`)).toString('base64'));

test('D137: one range, rooms and price for every day, in request sized parts', () => {
  const p = m.planRangeFill({ from: '2027-01-01', to: '2027-12-31', roomTypeId: 'rt', rooms: 6, price: 1500, ratePlanIds: ['a', 'b'], occupancy: 2, currency: 'TRY' });
  assert.equal(p.days, 365);
  assert.equal(p.inventory.flat().length, 365);
  assert.ok(p.inventory.every(c => c.length <= 400));
  assert.equal(p.rates.flat().length, 730);
  assert.ok(p.rates.every(c => c.length <= 500));
  assert.deepEqual(p.rates[0][0], { roomTypeId: 'rt', ratePlanId: 'a', stayDate: '2027-01-01', occupancy: 2, amount: 1500, currency: 'TRY', expectedVersion: null });
  assert.equal(p.inventory.flat().at(-1).stayDate, '2027-12-31');
});

test('D137: only rooms or only price; nothing given is no plan', () => {
  assert.equal(m.planRangeFill({ from: '2027-01-01', to: '2027-01-14', roomTypeId: 'rt', rooms: 3, price: null, ratePlanIds: ['a'], occupancy: 2, currency: 'TRY' }).rates.length, 0);
  assert.equal(m.planRangeFill({ from: '2027-01-01', to: '2027-01-14', roomTypeId: 'rt', rooms: null, price: null, ratePlanIds: ['a'], occupancy: 2, currency: 'TRY' }), null);
});

test('D137: "Kaydedilmemiş 14 gün" counts days, not cells', () => {
  const edits = { allotment: { '2027-01-01': '3', '2027-01-02': '3' }, stopSell: { '2027-01-01': true }, amount: { 'a|2027-01-01': '1500', 'b|2027-01-03': '1' } };
  assert.equal(m.unsavedDays(edits), 3);
  assert.equal(m.unsavedText(14), 'Kaydedilmemiş 14 gün');
  assert.equal(m.unsavedText(0), null);
  assert.equal(m.rangeFillDoneText('2027-01-12', '2027-01-25', 14, 6, 1500), '12.01.2027 - 25.01.2027 arası 14 gün kaydedildi: 6 oda, gecesi 1.500.');
});

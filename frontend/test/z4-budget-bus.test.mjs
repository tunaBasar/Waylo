import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const load = async p => {
  const src = ts.transpileModule(await readFile(new URL(p, import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
};
const b = await load('../src/lib/trip-budget-line.ts');
const r = await load('../src/lib/bus-round.ts');
const fmt = n => `₺${n.toLocaleString('tr-TR')}`;

test('z4: the budget line says how far over or how much is left, never blocks', () => {
  assert.deepEqual(b.budgetLine(6000, { amount: 11400, currency: 'TRY' }, fmt), { text: 'Bütçeniz ₺6.000, ₺5.400 üstündesiniz.', over: true });
  assert.deepEqual(b.budgetLine(6000, { amount: 5400, currency: 'TRY' }, fmt), { text: 'Bütçeniz ₺6.000, ₺600 kaldı.', over: false });
  assert.deepEqual(b.budgetLine(6000, { amount: 6000, currency: 'TRY' }, fmt), { text: 'Bütçeniz ₺6.000, ₺0 kaldı.', over: false });
  assert.equal(b.budgetLine(6000, { amount: 300, currency: 'EUR' }, fmt).text, 'Bütçeniz ₺6.000.');
  assert.equal(b.budgetLine(6000, null, fmt).text, 'Bütçeniz ₺6.000.');
  assert.equal(b.parseBudget('6.000'), 6000);
  assert.equal(b.parseBudget(''), null);
  assert.equal(b.parseBudget(0), null);
});

const plan = { hotel: { id: 'h' }, checkIn: '2027-02-08', checkOut: '2027-02-12', transport: 'BUS' };

test('z4: an overnight outbound bus of a bus plan keeps its return; the return leg and other plans do not', () => {
  const round = r.busRoundOf(plan, { departureDay: '2027-02-08', from: 'Ankara', to: 'Trabzon' }, { adults: 2 });
  assert.deepEqual(round, { returnDate: '2027-02-12', from: 'Trabzon', to: 'Ankara', adults: 2 });
  assert.equal(r.busRoundOf(plan, { departureDay: '2027-02-12', from: 'Trabzon', to: 'Ankara' }, { adults: 2 }), null);
  assert.equal(r.busRoundOf({ ...plan, transport: 'FLIGHT' }, { departureDay: '2027-02-08', from: 'Ankara', to: 'Trabzon' }, { adults: 2 }), null);
  assert.deepEqual(r.busReturnParams(round), { from: 'Trabzon', to: 'Ankara', date: '2027-02-12', adults: '2', leg: 'return' });
});

test('z4: the cart names a missing bus return until a bus back is in it', () => {
  const out = { vertical: 'BUS', when: { departAt: '2027-02-08T21:00', from: 'Ankara', to: 'Trabzon' }, request: { passengers: [] },
    busRound: { returnDate: '2027-02-12', from: 'Trabzon', to: 'Ankara', adults: 2 } };
  assert.equal(r.missingBusReturns([out]).length, 1);
  assert.equal(r.missingBusReturnText(r.missingBusReturns([out])[0]), 'Dönüş otobüsü seçilmedi. Dönüş: Trabzon - Ankara, 12.02.2027');
  const back = { vertical: 'BUS', when: { departAt: '2027-02-12T20:00', from: 'Trabzon', to: 'Ankara' }, request: {} };
  assert.equal(r.missingBusReturns([out, back]).length, 0);
});

test('z4: the return seat page takes the outbound travellers; identity only when the memory item has it', () => {
  const out = { vertical: 'BUS', when: { departAt: '2027-02-08T21:00', from: 'Ankara', to: 'Trabzon' },
    request: { passengers: [{ seatNo: 3, name: 'Elif Nur Kaya', gender: 'FEMALE', identityType: 'TCKN', identityNumber: '10000000146', birthDate: '1995-04-02' }] } };
  assert.deepEqual(r.outboundBusTravellers([out], 'Trabzon', 'Ankara'), [{ firstName: 'Elif Nur', lastName: 'Kaya', identityType: 'TCKN',
    identityNumber: '10000000146', nationality: '', gender: 'FEMALE', birthDate: '1995-04-02' }]);
  const stored = { ...out, request: { passengers: [{ seatNo: 3, name: 'Elif Kaya', gender: 'FEMALE', identityType: 'TCKN', birthDate: '1995-04-02' }] } };
  assert.equal(r.outboundBusTravellers([stored], 'Trabzon', 'Ankara')[0].identityNumber, '');
  assert.deepEqual(r.outboundBusTravellers([out], 'Ankara', 'Trabzon'), []);
});

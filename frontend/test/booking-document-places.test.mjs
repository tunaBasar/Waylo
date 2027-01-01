import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/booking-document-places.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
});
const { withPlaces } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const base = { subtotal: 1, currency: 'TRY', description: 'x' };
const hotelItem = { ...base, id: '1', vertical: 'HOTEL', hotelId: 'h' };
const carItem = { ...base, id: '2', vertical: 'CAR', pickupBranchId: 'p', returnBranchId: 'r' };

function fetchers({ failHotel = false, failBranch = [] } = {}) {
  const calls = { hotel: [], branch: [] };
  return {
    calls,
    hotel: async (id) => {
      calls.hotel.push(id);
      if (failHotel) throw new Error('500');
      return { name: 'Otel A', address: 'Cd. 1', city: 'Antalya', extra: 'x' };
    },
    branch: async (id) => {
      calls.branch.push(id);
      if (failBranch.includes(id)) throw new Error('404');
      return { name: `Sube ${id}`, address: `Adres ${id}`, extra: 'x' };
    },
  };
}

test('everything fetched', async () => {
  const f = fetchers();
  const [h, c] = await withPlaces([hotelItem, carItem], f);
  assert.deepEqual(h.hotel, { name: 'Otel A', address: 'Cd. 1', city: 'Antalya', phone: null, arrivalLines: null }); // D142: not stated stays null
  assert.deepEqual(c.pickupBranch, { name: 'Sube p', address: 'Adres p' });
  assert.deepEqual(c.returnBranch, { name: 'Sube r', address: 'Adres r' });
});

test('a failed hotel fetch only leaves its facts out', async () => {
  const [h, c] = await withPlaces([hotelItem, carItem], fetchers({ failHotel: true }));
  assert.equal(h.hotel, null);
  assert.equal(h.id, '1');
  assert.deepEqual(c.pickupBranch, { name: 'Sube p', address: 'Adres p' });
});

test('one of two failed branch fetches only drops that branch', async () => {
  const [c] = await withPlaces([carItem], fetchers({ failBranch: ['r'] }));
  assert.deepEqual(c.pickupBranch, { name: 'Sube p', address: 'Adres p' });
  assert.equal(c.returnBranch, null);
  const [d] = await withPlaces([carItem], fetchers({ failBranch: ['p'] }));
  assert.equal(d.pickupBranch, null);
  assert.deepEqual(d.returnBranch, { name: 'Sube r', address: 'Adres r' });
});

test('the same pickup and return branch is fetched once', async () => {
  const f = fetchers();
  const [c] = await withPlaces([{ ...carItem, returnBranchId: 'p' }], f);
  assert.deepEqual(f.calls.branch, ['p']);
  assert.deepEqual(c.returnBranch, c.pickupBranch);
});

test('an old order without ids makes no request', async () => {
  const f = fetchers();
  const items = [{ ...base, id: '1', vertical: 'HOTEL' }, { ...base, id: '2', vertical: 'CAR' }];
  const out = await withPlaces(items, f);
  assert.deepEqual(out, items);
  assert.deepEqual(f.calls, { hotel: [], branch: [] });
});

test('other verticals pass through unchanged', async () => {
  const f = fetchers();
  const items = [{ ...base, id: '3', vertical: 'FLIGHT' }, { ...base, id: '4', vertical: 'BUS', hotelId: 'h' }];
  const out = await withPlaces(items, f);
  assert.deepEqual(out, items);
  assert.deepEqual(f.calls, { hotel: [], branch: [] });
});

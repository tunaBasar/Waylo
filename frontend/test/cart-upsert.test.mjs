import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/cart-add.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const hotel = (id, quoteId, label = 'Ada Otel - Standart', stay = { checkIn: '2026-12-20', checkOut: '2026-12-22' }) =>
  ({ id, vertical: 'HOTEL', label, stay, request: { quoteId } });

test('same quoteId changes nothing', async () => {
  const { upsertHotelQuote } = await load();
  const items = [hotel('a', 'q1')];
  assert.equal(upsertHotelQuote(items, hotel('x', 'q1'), 'Ada Otel').result, 'same');
});

test('same hotel and stay with a new quoteId replaces in place', async () => {
  const { upsertHotelQuote, updatedMessage } = await load();
  const items = [hotel('a', 'q1'), { id: 'b', vertical: 'CAR', label: 'Araç', request: { offerId: 1 } }];
  const r = upsertHotelQuote(items, hotel('x', 'q2'), 'Ada Otel');
  assert.equal(r.result, 'replaced');
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0].request.quoteId, 'q2');
  assert.equal(r.items[0].id, 'a');
  assert.equal(updatedMessage('Ada Otel'), 'Ada Otel sepette güncellendi');
});

test('other dates or hotel are added as before', async () => {
  const { upsertHotelQuote } = await load();
  const items = [hotel('a', 'q1')];
  assert.equal(upsertHotelQuote(items, hotel('x', 'q2', 'Ada Otel - Standart', { checkIn: '2026-12-21', checkOut: '2026-12-22' }), 'Ada Otel').result, 'add');
  assert.equal(upsertHotelQuote(items, hotel('x', 'q2', 'Deniz Otel - Standart'), 'Deniz Otel').result, 'add');
});

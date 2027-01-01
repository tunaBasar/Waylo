import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/cart-add.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('addedMessage names the product and cuts long labels', async () => {
  const { addedMessage, shortCartLabel } = await load();
  assert.equal(addedMessage('Fiat Egea veya benzeri'), 'Fiat Egea veya benzeri sepete eklendi');
  assert.equal(addedMessage('   '), 'Ürün sepete eklendi');
  assert.equal(addedMessage('Hilton Antalya'), 'Hilton Antalya sepete eklendi');
  const long = 'A'.repeat(100);
  assert.equal(shortCartLabel(long).length, 60);
  assert.ok(shortCartLabel(long).endsWith('…'));
  assert.equal(shortCartLabel('İstanbul   -  Ankara\nkoltuk 12'), 'İstanbul - Ankara koltuk 12');
});

test('notAddedMessage tells a full cart from a duplicate', async () => {
  const { notAddedMessage } = await load();
  assert.equal(notAddedMessage(10, 10), 'Sepetiniz dolu (en fazla 10 ürün). Sepetten bir ürünü çıkarıp tekrar deneyin.');
  assert.equal(notAddedMessage(3, 10), 'Bu ürün zaten sepetinizde.');
});

test('canStartAdd blocks a second press and a disabled button', async () => {
  const { canStartAdd } = await load();
  assert.equal(canStartAdd(false, false), true);
  assert.equal(canStartAdd(true, false), false);
  assert.equal(canStartAdd(false, true), false);
  assert.equal(canStartAdd(false), true);
});

test('nextAfterAdd: outbound returns to transport, return goes on to the car', async () => {
  const { nextAfterAdd } = await load();
  const plan = { hotel: { id: '1' }, checkIn: '2026-12-10', checkOut: '2026-12-13', transport: 'FLIGHT' };
  const out = (arrivalDay, departureDay = arrivalDay) => ({ arrivalDay, departureDay });
  assert.equal(nextAfterAdd(plan, 'FLIGHT', out('2026-12-10', '2026-12-10')), '/plan/transport');
  assert.equal(nextAfterAdd(plan, 'FLIGHT', out('2026-12-09', '2026-12-09')), '/plan/transport');
  assert.equal(nextAfterAdd(plan, 'FLIGHT', { departureDay: '2026-12-13', arrivalDay: '2026-12-13' }), '/plan/car');
  assert.equal(nextAfterAdd(plan, 'FLIGHT', { departureDay: '2026-12-14', arrivalDay: '2026-12-14' }), '/plan/car');
  assert.equal(nextAfterAdd(plan, 'FLIGHT', { departureDay: '2026-12-11', arrivalDay: '2026-12-11' }), '/cart');
  assert.equal(nextAfterAdd(plan, 'FLIGHT', out('2026-12-08')), '/cart');
  assert.equal(nextAfterAdd(plan, 'BUS', out('2026-12-10')), '/cart');
  assert.equal(nextAfterAdd({ ...plan, hotel: undefined }, 'FLIGHT', out('2026-12-10')), '/cart');
  assert.equal(nextAfterAdd(null, 'BUS', out('2026-12-10')), '/cart');
  assert.equal(nextAfterAdd({ ...plan, transport: 'BUS' }, 'BUS', { departureDay: '2026-12-09', arrivalDay: '2026-12-10' }), '/plan/transport');
  // z4: an overnight bus leaves on the check-in day and arrives the next morning: still the outbound leg
  assert.equal(nextAfterAdd({ ...plan, transport: 'BUS' }, 'BUS', { departureDay: '2026-12-10', arrivalDay: '2026-12-11' }), '/plan/transport');
  assert.equal(nextAfterAdd(plan, 'FLIGHT', {}), '/cart');
});

test('the cart messages go through the translator, Turkish unchanged without one', async () => {
  const { addedMessage, notAddedMessage, updatedMessage } = await load();
  const en = { '{name} sepete eklendi': '{name} added to the cart', 'Bu ürün zaten sepetinizde.': 'This product is already in your cart.',
    '{name} sepette güncellendi': '{name} updated in the cart', 'Otel': 'Hotel',
    'Sepetiniz dolu (en fazla {count} ürün). Sepetten bir ürünü çıkarıp tekrar deneyin.': 'Your cart is full (at most {count} items).' };
  const t = (k, v) => (en[k] ?? k).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? String(v[n]) : m));
  assert.equal(addedMessage('Hilton Antalya', t), 'Hilton Antalya added to the cart');
  assert.equal(notAddedMessage(3, 10, t), 'This product is already in your cart.');
  assert.equal(notAddedMessage(10, 10, t), 'Your cart is full (at most 10 items).');
  assert.equal(updatedMessage(' ', t), 'Hotel updated in the cart');
  assert.equal(updatedMessage('Rixos'), 'Rixos sepette güncellendi');
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/cart-points.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('cart verticals map to pricing verticals', async () => {
  const { pricingVertical } = await load();
  assert.equal(pricingVertical('HOTEL'), 'OTEL');
  assert.equal(pricingVertical('CAR'), 'ARAÇ');
  assert.equal(pricingVertical('FLIGHT'), 'UÇUŞ');
  assert.equal(pricingVertical('BUS'), 'OTOBÜS');
  assert.equal(pricingVertical('X'), null);
});

test('the eligible total is the fare minus the promo discount, never negative', async () => {
  const { eligibleTotal, sumDiscounts } = await load();
  assert.equal(sumDiscounts([{ amount: 100 }, { amount: 20.55 }]), 120.55);
  assert.equal(sumDiscounts(null), 0);
  assert.equal(eligibleTotal(1000, 250), 750);
  assert.equal(eligibleTotal(1000, 0), 1000);
  assert.equal(eligibleTotal(100, 150), 0);
  assert.equal(eligibleTotal(100, -5), 100);
});

test('points follow the quote cap in 100 steps and never the pre-promo half', async () => {
  const { eligibleTotal, pointsFromQuote } = await load();
  // 1000 TL fare, 40 % promo -> 600 TL, half is 300 TL = 30000 points, balance is large: the server cap is 30000
  const eligible = eligibleTotal(1000, 400);
  const quote = { balance: 80000, maxPoints: 30000, maxDiscount: 300, currency: 'TRY' };
  assert.deepEqual(pointsFromQuote(quote, eligible, true), { points: 30000, discount: 300, newTotal: 300 });
  // a pre-promo cap would have said 50000 points, the quote's smaller cap wins
  assert.equal(pointsFromQuote({ ...quote, maxPoints: 30000 }, 600, true).points, 30000);
  // balance smaller than the cap, odd remainder dropped
  assert.equal(pointsFromQuote({ balance: 1250, maxPoints: 30000, maxDiscount: 300, currency: 'TRY' }, 600, true).points, 1200);
  assert.deepEqual(pointsFromQuote({ balance: 50, maxPoints: 0, maxDiscount: 0, currency: 'TRY' }, 600, true), { points: 0, discount: 0, newTotal: 600 });
});

test('off or no quote means no points', async () => {
  const { pointsFromQuote } = await load();
  const quote = { balance: 5000, maxPoints: 5000, maxDiscount: 50, currency: 'TRY' };
  assert.deepEqual(pointsFromQuote(quote, 200, false), { points: 0, discount: 0, newTotal: 200 });
  assert.deepEqual(pointsFromQuote(null, 200, true), { points: 0, discount: 0, newTotal: 200 });
});

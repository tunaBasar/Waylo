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

test('the cap base follows the server: PARTNER-funded items drop out whole, PLATFORM discounts only shrink', async () => {
  const { ineligibleShare, eligibleTotal } = await load();
  assert.equal(ineligibleShare(500, []), 0);
  assert.equal(ineligibleShare(500, null), 0);
  assert.equal(ineligibleShare(500, [{ amount: 100, fundedBy: 'PLATFORM' }]), 100);
  assert.equal(ineligibleShare(500, [{ amount: 100, fundedBy: 'PARTNER' }]), 500);
  assert.equal(ineligibleShare(100, [{ amount: 100, fundedBy: 'PLATFORM' }]), 100);
  // cart: hotel 1000 with a PARTNER campaign (-200), flight 600 with a PLATFORM promo (-100); the flight service fee is not in the fares
  const fare = 1600;
  const excluded = ineligibleShare(1000, [{ amount: 200, fundedBy: 'PARTNER' }]) + ineligibleShare(600, [{ amount: 100, fundedBy: 'PLATFORM' }]);
  assert.equal(eligibleTotal(fare, excluded), 500);
});

test('a promo lands once, on the first accepting item; an open-ticket coupon on the first bus item', async () => {
  const { promoExcluded, findOpenTicket, eligibleTotal } = await load();
  const plat = (amount) => [{ amount, fundedBy: 'PLATFORM' }];
  // promo previews on two hotels: the server applies it to the first only
  const items = [{ vertical: 'HOTEL', gross: 1000, lines: plat(100) }, { vertical: 'HOTEL', gross: 800, lines: plat(80) }];
  assert.equal(promoExcluded(items, null), 100);
  assert.equal(promoExcluded([{ vertical: 'HOTEL', gross: 1000, lines: null }], null), 0);
  // coupon of 300 on a 250 bus ticket: fully covered, the whole ticket leaves the base; the flight fee is not in the fares
  const cart = [{ vertical: 'FLIGHT', gross: 700, lines: null }, { vertical: 'BUS', gross: 250, lines: null }, { vertical: 'BUS', gross: 400, lines: null }];
  assert.equal(promoExcluded(cart, { amount: 300 }), 250);
  assert.equal(eligibleTotal(1350, promoExcluded(cart, { amount: 300 })), 1100);
  // coupon of 100 on a 250 ticket: a PLATFORM discount only shrinks the base
  assert.equal(promoExcluded(cart, { amount: 100 }), 100);
  assert.equal(promoExcluded([{ vertical: 'HOTEL', gross: 500, lines: null }], { amount: 100 }), 0);
  const list = [{ code: 'ABCD2345', amount: 120, used: false, validUntil: '2027-06-01T00:00:00' }, { code: 'USED2345', amount: 50, used: true, validUntil: null }];
  const now = Date.parse('2026-12-10T10:00:00');
  assert.equal(findOpenTicket(list, 'abcd2345', now).amount, 120);
  assert.equal(findOpenTicket(list, 'USED2345', now), null);
  assert.equal(findOpenTicket(list, 'ABCD2345', Date.parse('2027-07-01T00:00:00')), null);
  assert.equal(findOpenTicket(null, 'X', now), null);
});

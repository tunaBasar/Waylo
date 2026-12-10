import { eligibleTotal, findOpenTicket, ineligibleShare, pointsFromQuote, pricingVertical, promoExcluded, sumDiscounts } from '@/features/loyalty/cartPoints';

describe('cart points cap after the promo', () => {
  it('maps cart verticals to pricing verticals', () => {
    expect(pricingVertical('HOTEL')).toBe('OTEL');
    expect(pricingVertical('CAR')).toBe('ARAÇ');
    expect(pricingVertical('FLIGHT')).toBe('UÇUŞ');
    expect(pricingVertical('BUS')).toBe('OTOBÜS');
    expect(pricingVertical('X')).toBeNull();
  });

  it('eligible total is the fare minus the promo discount, never negative', () => {
    expect(sumDiscounts([{ amount: 100 }, { amount: 20.55 }])).toBe(120.55);
    expect(sumDiscounts(undefined)).toBe(0);
    expect(eligibleTotal(1000, 250)).toBe(750);
    expect(eligibleTotal(100, 150)).toBe(0);
    expect(eligibleTotal(100, -5)).toBe(100);
  });

  it('points follow the quote cap in 100 steps', () => {
    const eligible = eligibleTotal(1000, 400);
    const quote = { balance: 80000, maxPoints: 30000, maxDiscount: 300, currency: 'TRY' };
    expect(pointsFromQuote(quote, eligible, true)).toEqual({ points: 30000, discount: 300, newTotal: 300 });
    expect(pointsFromQuote({ ...quote, balance: 1250 }, 600, true).points).toBe(1200);
    expect(pointsFromQuote({ balance: 50, maxPoints: 0, maxDiscount: 0, currency: 'TRY' }, 600, true)).toEqual({ points: 0, discount: 0, newTotal: 600 });
  });

  it('off or no quote means no points', () => {
    const quote = { balance: 5000, maxPoints: 5000, maxDiscount: 50, currency: 'TRY' };
    expect(pointsFromQuote(quote, 200, false)).toEqual({ points: 0, discount: 0, newTotal: 200 });
    expect(pointsFromQuote(null, 200, true)).toEqual({ points: 0, discount: 0, newTotal: 200 });
  });

  it('the cap base follows the server: PARTNER-funded items drop out whole, PLATFORM discounts only shrink', () => {
    expect(ineligibleShare(500, [])).toBe(0);
    expect(ineligibleShare(500, undefined)).toBe(0);
    expect(ineligibleShare(500, [{ amount: 100, fundedBy: 'PLATFORM' }])).toBe(100);
    expect(ineligibleShare(500, [{ amount: 100, fundedBy: 'PARTNER' }])).toBe(500);
    expect(ineligibleShare(100, [{ amount: 100, fundedBy: 'PLATFORM' }])).toBe(100);
    // hotel 1000 with a PARTNER campaign (-200) plus flight 600 with a PLATFORM promo (-100); the flight fee is not in the fares
    const excluded = ineligibleShare(1000, [{ amount: 200, fundedBy: 'PARTNER' }]) + ineligibleShare(600, [{ amount: 100, fundedBy: 'PLATFORM' }]);
    expect(eligibleTotal(1600, excluded)).toBe(500);
  });

  it('a promo lands once, on the first accepting item; an open-ticket coupon on the first bus item', () => {
    const plat = (amount: number) => [{ amount, fundedBy: 'PLATFORM' }];
    const items = [{ vertical: 'HOTEL', gross: 1000, lines: plat(100) }, { vertical: 'HOTEL', gross: 800, lines: plat(80) }];
    expect(promoExcluded(items, null)).toBe(100);
    expect(promoExcluded([{ vertical: 'HOTEL', gross: 1000, lines: null }], null)).toBe(0);
    const cart = [{ vertical: 'FLIGHT', gross: 700, lines: null }, { vertical: 'BUS', gross: 250, lines: null }, { vertical: 'BUS', gross: 400, lines: null }];
    expect(promoExcluded(cart, { amount: 300 })).toBe(250);
    expect(eligibleTotal(1350, promoExcluded(cart, { amount: 300 }))).toBe(1100);
    expect(promoExcluded(cart, { amount: 100 })).toBe(100);
    expect(promoExcluded([{ vertical: 'HOTEL', gross: 500, lines: null }], { amount: 100 })).toBe(0);
    const list = [{ code: 'ABCD2345', amount: 120, used: false, validUntil: '2027-06-01T00:00:00' }, { code: 'USED2345', amount: 50, used: true, validUntil: null }];
    const now = Date.parse('2026-12-10T10:00:00');
    expect(findOpenTicket(list, 'abcd2345', now)?.amount).toBe(120);
    expect(findOpenTicket(list, 'USED2345', now)).toBeNull();
    expect(findOpenTicket(list, 'ABCD2345', Date.parse('2027-07-01T00:00:00'))).toBeNull();
    expect(findOpenTicket(null, 'X', now)).toBeNull();
  });
});

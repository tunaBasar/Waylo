import { eligibleTotal, pointsFromQuote, pricingVertical, sumDiscounts } from '@/features/loyalty/cartPoints';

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
});

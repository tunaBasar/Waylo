import { discoverQueryString } from '@/features/hotels/api';
import { LANDING_QUERY, LANDING_STAY_TEXT, landingCardLabel, landingPriceText } from '@/features/hotels/landing';

describe('hotel landing', () => {
  it('builds the discover query without a city', () => {
    expect(discoverQueryString(LANDING_QUERY)).toBe('adults=2&page=0&size=10&sort=price&days=30');
  });
  it('keeps the planner query with a city, city first', () => {
    expect(discoverQueryString({ city: 'İstanbul', adults: 2, page: 0, size: 20, sort: 'price', from: '2026-12-01', days: 14, maxPrice: 2000 }))
      .toBe('city=%C4%B0stanbul&adults=2&page=0&size=20&sort=price&from=2026-12-01&days=14&maxPrice=2000');
  });
  it('formats the price and the card label', () => {
    const price = { amount: 1300, currency: 'TRY' };
    expect(landingPriceText(price).replace(/\u00a0/g, ' ')).toBe("Gecelik ₺1.300,00'den başlayan");
    expect(landingCardLabel({ name: 'Otel Ada', city: 'İzmir', fromPrice: price }).replace(/\u00a0/g, ' ')).toBe("Otel Ada, İzmir, gecelik ₺1.300,00'den başlayan");
    expect(LANDING_STAY_TEXT).toBe('2 kişi, 1 gece');
  });
});

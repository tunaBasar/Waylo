import { addDays, cheapestStay, istanbulToday, priceLineText } from '../src/features/packages/packagePrice';

// CURATED-PACKAGES-CONTRACT 7 price line; same cases as frontend/test/package-price.test.mjs.
const norm = (s: string | null) => (s ?? '').replace(/\u00a0/g, ' ');
const day = (date: string, amount: number | null, available = true) => ({ date, available, price: amount === null ? null : { amount, currency: 'TRY' } });
const TODAY = '2026-12-14';
const open = { startFrom: null, startTo: null };

describe('package price line', () => {
  it('cheapest run of consecutive available nights wins', () => {
    const days = [day('2026-12-14', 1000), day('2026-12-15', 1000), day('2026-12-16', 500), day('2026-12-17', 600), day('2026-12-18', 2000)];
    expect(cheapestStay(days, 2, open, TODAY)).toEqual({ total: 1100, currency: 'TRY', checkIn: '2026-12-16' });
  });

  it('a run is broken by an unavailable or unpriced night and needs all its nights in the calendar', () => {
    expect(cheapestStay([day('2026-12-14', 100), day('2026-12-15', 100, false), day('2026-12-16', 100)], 2, open, TODAY)).toBeNull();
    expect(cheapestStay([day('2026-12-14', 100), day('2026-12-15', null)], 2, open, TODAY)).toBeNull();
    expect(cheapestStay([day('2026-12-14', 100)], 2, open, TODAY)).toBeNull();
  });

  it('check-in stays inside the package window and never before today', () => {
    const days = [day('2026-12-13', 10), day('2026-12-14', 50), day('2026-12-15', 50), day('2026-12-16', 20), day('2026-12-17', 20), day('2026-12-18', 20)];
    expect(cheapestStay(days, 1, open, TODAY)?.checkIn).toBe('2026-12-16');
    expect(cheapestStay(days, 1, { startFrom: '2026-12-17', startTo: null }, TODAY)?.checkIn).toBe('2026-12-17');
    expect(cheapestStay(days, 1, { startFrom: null, startTo: '2026-12-15' }, TODAY)?.checkIn).toBe('2026-12-14');
    expect(cheapestStay(days, 1, { startFrom: '2027-01-01', startTo: null }, TODAY)).toBeNull();
  });

  it('mixed currencies, empty or failed calendars and bad nights give no price', () => {
    expect(cheapestStay([day('2026-12-14', 100), { date: '2026-12-15', available: true, price: { amount: 100, currency: 'EUR' } }], 2, open, TODAY)).toBeNull();
    expect(cheapestStay([], 2, open, TODAY)).toBeNull();
    expect(cheapestStay(null, 2, open, TODAY)).toBeNull();
    expect(cheapestStay([day('2026-12-14', 100)], 0, open, TODAY)).toBeNull();
  });

  it('price line text with Turkish grouping and TL', () => {
    expect(norm(priceLineText({ total: 4500, currency: 'TRY', checkIn: TODAY }, 3))).toBe("2 yetişkin · 3 gece konaklama 4.500 TL'den");
    expect(norm(priceLineText({ total: 1234.6, currency: 'TRY', checkIn: TODAY }, 2))).toBe("2 yetişkin · 2 gece konaklama 1.235 TL'den");
    expect(priceLineText(null, 2)).toBeNull();
  });

  it('addDays crosses month ends and istanbulToday is an ISO date', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('bad', 1)).toBeNull();
    expect(istanbulToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(istanbulToday(new Date('2026-12-14T22:30:00Z'))).toBe('2026-12-15');
  });
});

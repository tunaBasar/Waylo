import { resultPriceInfo } from '../src/features/hotels/resultPrice';

jest.mock('expo-secure-store', () => ({}));

const base = { totalAmount: 5200, currency: 'TRY', nights: 2, mealPlan: 'BREAKFAST', cancellationPolicy: 'FREE_CANCELLATION', freeCancellationDaysBefore: 3 };

describe('resultPriceInfo', () => {
  it('builds the price line and badges', () => {
    const r = resultPriceInfo(base, '2026-12-20', new Date('2026-11-30T10:00:00Z'));
    expect(r?.line.startsWith('2 gece, toplam ')).toBe(true);
    expect(r?.line).toContain('5.200,00');
    expect(r?.lead).toBe('2 gece, toplam');
    expect(r?.amount).toContain('5.200,00');
    expect(r?.line).toBe(`${r?.lead} ${r?.amount}`);
    expect(r?.badges).toEqual(['Kahvaltı dahil', 'Girişten 3 gün öncesine, 16.12.2026 gün sonuna kadar ücretsiz iptal']);
  });
  it('shows non refundable', () => {
    const r = resultPriceInfo({ ...base, cancellationPolicy: 'NON_REFUNDABLE', freeCancellationDaysBefore: null, mealPlan: 'ROOM_ONLY' }, '2026-12-20');
    expect(r?.badges).toEqual(['Sadece oda', 'İade edilmez']);
  });
  it('is null without an offer', () => {
    expect(resultPriceInfo(undefined, '2026-12-20')).toBeNull();
    expect(resultPriceInfo(null, '2026-12-20')).toBeNull();
  });
});

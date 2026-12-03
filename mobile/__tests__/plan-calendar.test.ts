import type { CalendarDay } from '@/api';
import { cheapestNights, monthIndexFor, priceChip, rangeSummaryText, rangeTotal, totalFromText } from '@/features/plan/plan';

const day = (date: string, amount: number | null, available = true): CalendarDay => ({ date, available, price: amount == null ? null : { amount, currency: 'TRY' } });

test('price chip is "₺3.680", never abbreviated', () => {
  expect(priceChip(3680)).toBe('₺3.680');
  expect(priceChip(11040.4)).toBe('₺11.040');
  expect(priceChip(950, 'EUR')).toBe('€950');
});

test('cheapest nights of the visible month get the dot, equal prices none', () => {
  const m = [day('2026-12-01', 3680), day('2026-12-02', 3200), null, day('2026-12-04', 3200), day('2026-12-05', 2000, false)];
  expect([...cheapestNights(m)].sort()).toEqual(['2026-12-02', '2026-12-04']);
  expect(cheapestNights([day('2026-12-01', 100), day('2026-12-02', 100)]).size).toBe(0);
  expect(cheapestNights([]).size).toBe(0);
});

test('range total sums the shown nightly prices and flags missing prices', () => {
  const days = [day('2026-12-01', 3680), day('2026-12-02', 3680), day('2026-12-03', 3680), day('2026-12-04', 100)];
  expect(rangeTotal(days, '2026-12-01', '2026-12-04')).toEqual({ nights: 3, total: 11040, currency: 'TRY', complete: true });
  expect(rangeTotal([day('2026-12-01', 3680), day('2026-12-02', null)], '2026-12-01', '2026-12-03').complete).toBe(false);
  expect(rangeTotal(days, '2026-12-04', '2026-12-04').complete).toBe(false);
});

test('summary texts', () => {
  expect(rangeSummaryText('2026-12-01', '2026-12-04')).toBe('3 gece · 01.12 - 04.12');
  expect(totalFromText(11040)).toBe("₺11.040'den başlayan toplam");
});

test('the month of the check-in is shown first', () => {
  const months = [{ cells: [day('2026-12-30', 1)] }, { cells: [null, day('2027-01-02', 1)] }];
  expect(monthIndexFor(months, '2027-01-02')).toBe(1);
  expect(monthIndexFor(months, null)).toBe(0);
  expect(monthIndexFor(months, '2030-01-01')).toBe(0);
});

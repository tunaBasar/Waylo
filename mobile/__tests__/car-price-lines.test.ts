import { carAverageText, carPriceLinesText, hasSeasonLines, lastDayRate } from '@/features/cars/carPriceLines';
import { bookingDocumentHtml } from '@/features/orders/bookingDocument';

// D125 CAR-SEASON-PRICES-CONTRACT 4: same behaviour as the web twin (frontend/test/car-season-prices.test.mjs).
const tl = (v: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(v);
const two = [{ days: 3, dailyRate: 1200, season: null }, { days: 2, dailyRate: 1500, season: 'Yaz' }];

test('one price keeps today\'s line', () => {
  expect(hasSeasonLines([{ days: 5, dailyRate: 1200 }])).toBe(false);
  expect(carPriceLinesText([{ days: 5, dailyRate: 1200 }], tl)).toBeNull();
  expect(carAverageText(1200, null, tl)).toBeNull();
});

test('two prices: average and lines from the server', () => {
  expect(carAverageText(1320, two, tl)).toBe('günlük ortalama ₺1.320,00');
  expect(carPriceLinesText(two, tl)).toBe('3 gün ₺1.200,00, 2 gün ₺1.500,00');
  expect(lastDayRate(two, 1320)).toBe(1500);
});

test('booking document shows the lines only with more than one price', () => {
  const order = { id: 'o1', status: 'CONFIRMED', currency: 'TRY', totalAmount: 6600, createdAt: '2027-05-01T09:00:00Z',
    items: [{ id: 'c1', vertical: 'CAR', description: 'Fiat Egea, 5 gün', subtotal: 6600, currency: 'TRY',
      carPrice: { dailyRate: 1320, priceLines: two } }] };
  const html = bookingDocumentHtml(order, [], new Date('2027-05-01T10:00:00Z'));
  expect(html).toContain('3 gün ₺1.200,00, 2 gün ₺1.500,00');
  expect(html).toContain('Günlük ortalama');
  const one = bookingDocumentHtml({ ...order, items: [{ ...order.items[0], carPrice: { dailyRate: 1320, priceLines: [{ days: 5, dailyRate: 1320 }] } }] }, [], new Date('2027-05-01T10:00:00Z'));
  expect(one).not.toContain('Günlük ortalama');
});

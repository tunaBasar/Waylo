import { orderBalance, orderBalanceText } from '@/features/orders/balance';

test('order balance after a partial cancel: paid, refunded, remaining to the kuruş', () => {
  expect(orderBalance({ totalAmount: 28757.75, items: [{ cancelOutcome: null }] })).toBeNull();
  const b = orderBalance({ totalAmount: 28757.75, items: [{ cancelOutcome: 'REFUND', refundAmount: 13800 }, { cancelOutcome: 'REFUND', refundAmount: 0.1 }, {}] });
  expect(b).toEqual({ paid: 28757.75, refunded: 13800.1, remaining: 14957.65 });
  expect(orderBalanceText(b!, (v) => v.toFixed(2))).toBe('Ödenen: 28757.75 · İade edilen: 13800.10 · Kalan: 14957.65');
});

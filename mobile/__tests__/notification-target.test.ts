import { notificationHref, notificationTarget } from '@/features/notifications/target';

const n = (subject: string | null, bookingId: string | null = null) => ({ subject, bookingId });

test('friend notifications open the friends screen', () => {
  expect(notificationTarget(n('Yeni arkadaşlık isteği'))).toEqual({ kind: 'friends' });
  expect(notificationTarget(n('Arkadaşlık isteğin kabul edildi'))).toEqual({ kind: 'friends' });
});
test('split invitation opens the invitations screen', () => {
  expect(notificationTarget(n('Hesap bölüşme daveti', 'o1'))).toEqual({ kind: 'split-invitations' });
});
test('other split and order notifications open the order when an id is present', () => {
  for (const s of ['Bölüşme payı reddedildi', 'Pay ödeme onay kodu', 'Hesap bölüşme tamamlandı', 'Hesap bölüşme süresi doldu', 'Siparişiniz onaylandı', 'Siparişiniz iptal edildi']) {
    expect(notificationTarget(n(s, 'o1'))).toEqual({ kind: 'order', orderId: 'o1' });
  }
});
test('without an order id the most relevant list opens', () => {
  expect(notificationTarget(n('Bölüşme payı reddedildi'))).toEqual({ kind: 'split-invitations' });
  expect(notificationTarget(n('Siparişiniz onaylandı'))).toEqual({ kind: 'orders' });
});
test('unrelated notifications have no target; hrefs', () => {
  expect(notificationTarget(n('Rezervasyonunuz alindi', 'b1'))).toBeNull();
  expect(notificationTarget(n(null))).toBeNull();
  expect(notificationHref({ kind: 'order', orderId: 'o 1' })).toBe('/orders/o%201');
  expect(notificationHref({ kind: 'friends' })).toBe('/friends');
});

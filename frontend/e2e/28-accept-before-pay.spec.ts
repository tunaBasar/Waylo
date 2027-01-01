import { expect, test } from '@playwright/test';
import { api, loadState, login, patchState, signIn } from './helpers';

// Legal 6.3 (CANLI-KONTROL-51 6): the pre-information form and distance sales contract box is never preticked and the
// sandbox payment stays disabled until it is ticked; the acceptance is stored before the box shows as ticked.
test('payment is blocked until the pre-information and contract box is ticked', async ({ page, context }) => {
  const s = loadState();
  const cust = (await login(s.customer)).token;
  const hp = (await login(s.hotelPartner)).token;
  const rooms = await api<{ id: string; name: string }[]>('GET', `/api/hotels/${s.hotelId}/room-types`, undefined, hp);
  const plans = await api<{ id: string; name: string }[]>('GET', `/api/hotels/${s.hotelId}/rate-plans`, undefined, hp);
  const room = rooms.data.find(r => r.name === s.roomName)!;
  const plan = plans.data.find(p => p.name === s.planName)!;
  const quote = await api('POST', '/api/quotes', { hotelId: s.hotelId, roomTypeId: room.id, ratePlanId: plan.id, checkIn: s.checkIn, checkOut: s.checkOut, rooms: 1, adults: 2, childrenAges: [] }, cust);
  expect([200, 201]).toContain(quote.status);
  const created = await api('POST', '/api/orders/package', { items: [{ vertical: 'HOTEL', quoteId: quote.data.quoteId }] }, cust);
  expect([200, 201]).toContain(created.status);
  const orderId = created.data.id as string;
  patchState({ orderIds: [...loadState().orderIds, orderId] });

  await signIn(context, s.customer);
  await page.goto('/orders');
  const card = page.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`);
  await expect(card).toContainText('Ödeme bekleniyor');
  const box = card.getByTestId('legal-accept-box');
  const pay = card.getByRole('button', { name: 'Ödeme yap (TEST ÖDEME)' });
  await expect(box).not.toBeChecked();
  // 052eea6f: the button stays pressable, a press with the box unticked pays nothing and focuses the box
  await pay.click();
  await expect(box).toBeFocused();
  await expect(card).toContainText('Ödeme bekleniyor');
  await expect(card).toContainText('Ödemeye geçmek için ön bilgilendirme formunu ve mesafeli satış sözleşmesini onaylayın.');
  await expect(card.getByTestId('legal-accept-link')).toHaveAttribute('href', new RegExp(`/orders/${orderId}/sozlesme`));

  await box.click();
  await expect(box).toBeChecked();
  // unticking blocks again
  await box.click();
  await expect(box).not.toBeChecked();
  await pay.click();
  await expect(box).toBeFocused();
  await expect(card).toContainText('Ödeme bekleniyor');
  // the order stays unpaid: cancel it so the fixture stock is not held
  await api('POST', `/api/orders/${orderId}/cancel`, {}, cust);
});

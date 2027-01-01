import { expect, test } from '@playwright/test';
import { deleteOrders, loadState, login, must, patchState, payTestOrder, psql, signIn } from './helpers';

// y5 (8) 29748683: an order with more than one cancellable thing shows ONE "İptal et" that opens a choice: the whole order
// or one item. Each choice opens its refund step at once, Vazgeç goes back, and the chooser's Vazgeç gives the focus back
// to the button. Fixture: a paid order of two single rooms of the fixture hotel (D146 split, two HOTEL items).
// Clean-up: the order with deleteOrders and state.orderIds.

const orderIds: string[] = [];
test.afterAll(() => { deleteOrders(orderIds); });

test('cancel choice: two items, whole order, one item, Vazgeç', async ({ page, context }) => {
  test.setTimeout(150_000);
  const s = loadState();
  const token = (await login(s.customer)).token;
  const [roomTypeId, ratePlanId] = psql('hotel_db', `SELECT r.id || '|' || p.id FROM room_types r JOIN rate_plans p ON p.hotel_id = r.hotel_id WHERE r.hotel_id='${s.hotelId}' LIMIT 1`).split('|');
  const quote = () => must<{ quoteId: string }>('POST', '/api/quotes', { hotelId: s.hotelId, roomTypeId, ratePlanId, checkIn: s.checkIn, checkOut: s.checkOut,
    rooms: 1, adults: 2, childrenAges: [] }, token);
  const q1 = await quote();
  const q2 = await quote();
  const order = await must<{ id: string; items: { id: string }[] }>('POST', '/api/orders/package',
    { items: [{ vertical: 'HOTEL', quoteId: q1.quoteId }, { vertical: 'HOTEL', quoteId: q2.quoteId }] }, token);
  orderIds.push(order.id);
  patchState({ orderIds: [...loadState().orderIds, order.id] });
  expect(order.items).toHaveLength(2);

  await signIn(context, s.customer);
  await page.goto(`/orders#order-${order.id}`);
  const card = page.locator(`[data-testid="order-card"][data-order-id="${order.id}"]`);
  await payTestOrder(card);
  await expect(card).toContainText('Onaylandı');

  const open = card.getByTestId('cancel-button');
  await expect(open).toHaveText('İptal et');
  await open.click();
  const group = card.getByRole('group', { name: 'Neyi iptal etmek istiyorsunuz?' });
  await expect(group).toBeVisible();
  await expect(card.getByTestId('cancel-choice-order')).toHaveText('Tüm siparişi iptal et');
  await expect(card.getByTestId('cancel-choice-item')).toHaveCount(2);

  // whole order: the refund step of the order opens at once; Vazgeç leaves without cancelling
  await card.getByTestId('cancel-choice-order').click();
  await expect(card.getByTestId('refund-preview')).toBeVisible();
  await card.getByRole('button', { name: 'Vazgeç' }).first().click();
  await expect(card.getByTestId('refund-preview')).toHaveCount(0);

  // one item: its own refund step
  if (!(await group.isVisible())) await card.getByTestId('cancel-button').click();
  await card.getByTestId('cancel-choice-item').first().click();
  await expect(card.getByTestId('item-cancel-quote-block')).toBeVisible();
  await card.getByRole('button', { name: 'Vazgeç' }).first().click();
  await expect(card.getByTestId('item-cancel-quote-block')).toHaveCount(0);

  // the chooser's Vazgeç gives the focus back to "İptal et"; nothing was cancelled
  if (!(await group.isVisible())) await card.getByTestId('cancel-button').click();
  await group.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(card.getByTestId('cancel-button')).toBeFocused();
  const after = await must<{ status: string; items: { cancelOutcome?: string | null }[] }>('GET', `/api/orders/${order.id}`, undefined, token);
  expect(after.status).toBe('CONFIRMED');
  expect(after.items.every(i => !i.cancelOutcome)).toBe(true);
});

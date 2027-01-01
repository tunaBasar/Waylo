import { expect, test } from '@playwright/test';
import { deleteOrders, loadState, login, must, patchState, payTestOrder, psql, signIn } from './helpers';

// D146 + y4 (hog 01.01, order #e15fcad9): two rooms booked one by one keep each room's own people. Quote page for 2 rooms /
// 4 adults, "Odaları ayrı ayrı iptal edebileyim", lead Ayten Kaplan (room 1), room 2 Mert Yalçın and Selin Yalçın; the order
// has two HOTEL items, "Kısaca" names each room with its guests, after the TEST payment the cancel choice of room 2 says
// "2. oda, Mert Yalçın" and refunds that room's price, room 1 stays, and the hotel sees Mert Yalçın on room 2 (API).
// Clean-up: the order with deleteOrders and state.orderIds.

const orderIds: string[] = [];
test.afterAll(() => { deleteOrders(orderIds); });

test('split rooms keep their names: order, Kısaca, cancel choice, refund, hotel side', async ({ page, context }) => {
  test.setTimeout(180_000);
  const s = loadState();
  const token = (await login(s.customer)).token;
  const [roomTypeId, ratePlanId] = psql('hotel_db', `SELECT r.id || '|' || p.id FROM room_types r JOIN rate_plans p ON p.hotel_id = r.hotel_id WHERE r.hotel_id='${s.hotelId}' LIMIT 1`).split('|');
  const quote = await must<{ quoteId: string }>('POST', '/api/quotes', { hotelId: s.hotelId, roomTypeId, ratePlanId, checkIn: s.checkIn, checkOut: s.checkOut,
    rooms: 2, adults: 4, childrenAges: [] }, token);

  await signIn(context, s.customer);
  await page.goto(`/quotes/${quote.quoteId}`);
  await page.getByTestId('quote-split-rooms').getByRole('checkbox').check();
  const open = page.getByTestId('special-request-open');
  if (await open.count()) await open.first().click();
  await page.getByLabel('2. oda, misafir adı ve soyadı').fill('Mert Yalçın');
  await page.getByLabel('2. oda, diğer misafir (isteğe bağlı)').fill('Selin Yalçın');
  await page.getByTestId('quote-direct-toggle').click();
  await page.getByLabel('Misafir adı', { exact: true }).fill('Ayten');
  await page.getByLabel('Misafir soyadı', { exact: true }).fill('Kaplan');
  await page.getByRole('button', { name: 'Ödemeye geç' }).click();
  await page.waitForURL(/\/orders\?created=/, { timeout: 60_000 });
  const orderId = new URL(page.url()).searchParams.get('created')!;
  orderIds.push(orderId);
  patchState({ orderIds: [...loadState().orderIds, orderId] });

  const order = await must<{ items: { id: string; vertical: string; unitAmount: number; subtotal?: number }[] }>('GET', `/api/orders/${orderId}`, undefined, token);
  expect(order.items.map(i => i.vertical), 'one HOTEL item per room').toEqual(['HOTEL', 'HOTEL']);

  const card = page.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`);
  const brief = card.getByTestId('order-summary');
  await expect(brief).toContainText('1. oda');
  await expect(brief).toContainText('2. oda');
  await expect(brief).toContainText('Ayten Kaplan');
  await expect(brief).toContainText('Mert Yalçın');
  await expect(brief).toContainText('Selin Yalçın');

  await payTestOrder(card);
  await expect(card).toContainText('Onaylandı');

  // the hotel side: room 2 names Mert Yalçın, as its lead guest (arrivals row) or among its guest names (special request)
  const hp = (await login(s.hotelPartner)).token;
  const arrivals = await must<{ items: { orderItemId: string; guestFirstName: string | null; guestLastName: string | null }[] }>('GET',
    `/api/partner/organizations/${s.hotelOrgId}/hotel-arrivals?hotelId=${s.hotelId}&day=${s.checkIn}&kind=ARRIVING&size=200`, undefined, hp);
  const row = arrivals.items.find(r => r.orderItemId === order.items[1].id);
  const reqs = await must<{ orderItemId: string; guestNames: string[][] | null }[]>('GET', `/api/partner/organizations/${s.hotelOrgId}/special-requests`, undefined, hp);
  const room2Names = [`${row?.guestFirstName ?? ''} ${row?.guestLastName ?? ''}`.trim(),
    ...(reqs.find(r => r.orderItemId === order.items[1].id)?.guestNames ?? []).flat()];
  expect(room2Names, 'hotel sees Mert Yalçın on room 2').toContain('Mert Yalçın');

  // cancel room 2: the choice names it, the refund is that room's price, room 1 stays
  await card.getByTestId('cancel-button').click();
  const room2 = card.getByTestId('cancel-choice-item').filter({ hasText: '2. oda' });
  await expect(room2).toContainText('2. oda, Mert Yalçın');
  await room2.click();
  const block = card.getByTestId('item-cancel-quote-block');
  await expect(block).toBeVisible();
  const q = await must<{ refundTry: number }>('GET', `/api/orders/${orderId}/items/${order.items[1].id}/cancel-quote`, undefined, token);
  const paid = Number(order.items[1].subtotal ?? order.items[1].unitAmount);
  expect(Math.round(q.refundTry * 100), 'refund = room 2 price').toBe(Math.round(paid * 100));
  await block.getByRole('button', { name: /iptal et/i }).last().click();
  await expect.poll(async () => (await must<{ items: { id: string; cancelOutcome?: string | null }[] }>('GET', `/api/orders/${orderId}`, undefined, token))
    .items.map(i => !!i.cancelOutcome)).toEqual([false, true]);
});

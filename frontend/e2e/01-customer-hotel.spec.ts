import { expect, test } from '@playwright/test';
import { api, expectNoRawIcons, loadState, login, patchState, pickDate, psql, signIn, payTestOrder } from './helpers';

test('customer: hotel search -> quote -> cart -> sandbox pay -> CONFIRMED with QR -> cancellation preview', async ({ page, context }) => {
  const s = loadState();
  await signIn(context, s.customer);

  // search
  await page.goto('/hotels');
  await page.getByPlaceholder('Şehir girin').fill(s.hotelCity);
  await page.getByRole('option', { name: s.hotelCity, exact: true }).click(); // typeahead: pick the city from the list
  await pickDate(page, page.getByRole('button', { name: /^Giriş: / }), s.checkIn);
  await pickDate(page, page.getByRole('button', { name: /^Çıkış: / }), s.checkOut);
  await page.getByRole('spinbutton').nth(1).fill('2'); // adults (fixture rates are for 2)
  await page.getByRole('button', { name: 'Ara' }).first().click();
  const result = page.getByRole('link', { name: new RegExp(s.hotelName) });
  await expect(result).toBeVisible();
  await expectNoRawIcons(page);

  // detail with availability
  await result.click();
  await expect(page.getByRole('heading', { name: s.hotelName }).first()).toBeVisible();
  await expect(page.getByTestId('room-group').first().getByText(s.roomName).first()).toBeVisible();
  await expect(page.getByTestId('room-group').first().getByText('Kahvaltı dahil').first()).toBeVisible(); // rate row of the room card (fixture plan: BREAKFAST)
  await expect(page.getByText(/2 gece/).first()).toBeVisible();
  await expectNoRawIcons(page);

  // quote: the room card's rate row "Seç" locks the price
  await page.getByRole('button', { name: /^Seç: / }).first().click();
  await page.waitForURL(/\/quotes\//);
  await expect(page.getByText('Fiyat kilitli').first()).toBeVisible();
  await expect(page.getByText(s.checkIn.split('-').reverse().join('.')).first()).toBeVisible();
  await expect(page.getByText(/2\.500,00/).first()).toBeVisible();
  await expectNoRawIcons(page);

  // "Ulaşım ekle" puts the hotel into the cart and opens the transport step; choose own transport, then go to the cart
  await page.getByRole('button', { name: 'Ulaşım ekle' }).click();
  await page.waitForURL(/\/plan\/transport/);
  await page.getByRole('button', { name: /Kendim gideceğim/ }).click();
  await page.getByRole('link', { name: 'Sepete git' }).click();
  await page.waitForURL(/\/cart/);
  await expect(page.locator('li', { hasText: s.roomName })).toHaveCount(1);
  await expect(page.getByText(/Toplam \(indirim öncesi\)/)).toContainText('2.500,00');
  await page.getByRole('button', { name: 'Sepeti satın al' }).click();

  // order + sandbox payment
  await page.waitForURL(/\/orders\?created=/);
  const orderId = new URL(page.url()).searchParams.get('created')!;
  patchState({ hotelOrderId: orderId });
  const card = page.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`);
  await expect(card).toContainText('Ödeme bekleniyor');
  await expect(card).toContainText('2.500,00');
  await payTestOrder(card);
  await expect(card).toContainText('Onaylandı');
  await expect(card.getByAltText(/^Karekod: /)).toBeVisible();
  // D140: with a short code the long code is only in the QR (its alt text), the card says "Kısa kod: ABCD-EFGH"
  const code = (await card.getByAltText(/^Karekod: /).first().getAttribute('alt'))?.replace(/^Karekod: /, '');
  expect(code).toMatch(/^WAYLO1:/);
  await expect(card.getByTestId('short-code')).toContainText(/Kısa kod: [2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}/);
  await expectNoRawIcons(page);

  // backend agrees
  const t = await login(s.customer);
  const o = await api('GET', `/api/orders/${orderId}`, undefined, t.token);
  expect(o.data.status).toBe('CONFIRMED');
  expect(o.data.items[0].vertical).toBe('HOTEL');
  const itemId = o.data.items[0].id as string;
  patchState({ hotelItemId: itemId });
  expect(psql('package_booking_db', `SELECT count(*) FROM vouchers WHERE order_item_id='${itemId}'`)).toBe('1');

  // cancellation preview (no cancel)
  await card.getByTestId('cancel-button').click();
  await expect(card.getByTestId('cancel-confirm')).toBeVisible();
  await expect(card.getByTestId('refund-preview')).toContainText(/\d/);
  await card.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(card.getByTestId('cancel-confirm')).toHaveCount(0);
  await expect(card).toContainText('Onaylandı');
});
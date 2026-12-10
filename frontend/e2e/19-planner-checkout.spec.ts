import { expect, test } from '@playwright/test';
import { api, expectNoRawIcons, loadState, login, patchState } from './helpers';

test('guest: planner home -> hotel stay -> login at the room "Seç" -> quote -> transport -> cart -> own transport -> pay -> CONFIRMED with QR', async ({ page }) => {
  const s = loadState();

  // discover as a guest (no login needed, D33)
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Nereye gitmek istersiniz?' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Tatil' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('combobox', { name: 'Tatil şehri' }).fill(s.hotelCity);
  await page.getByRole('option', { name: s.hotelCity, exact: true }).click(); // typeahead: pick the city from the list
  await page.getByRole('button', { name: '1-2 ay sonra' }).click(); // the fixture stock is around day 50
  await page.getByRole('button', { name: 'Otelleri göster' }).click();
  await page.waitForURL(/\/plan\?/);
  expect(page.url()).not.toContain('/login');
  const card = page.getByTestId('plan-hotel-card').filter({ hasText: s.hotelName });
  await expect(card).toBeVisible();
  await expectNoRawIcons(page);

  // hotel calendar: check-in = first priced night (1.000 TL), check-out = the day after the second night
  await card.click();
  await page.waitForURL(/\/plan\/hotel\//);
  const planUrl = page.url();
  await expect(page.getByRole('heading', { name: s.hotelName })).toBeVisible();
  const checkInDay = page.getByRole('button', { name: /, 1\.000 TL$/ });
  await expect(checkInDay).toBeVisible();
  const labels = await page.getByTestId('plan-day').evaluateAll(els => els.map(e => e.getAttribute('aria-label') ?? ''));
  const lastNight = labels.findIndex(l => /, 1\.500 TL$/.test(l));
  expect(lastNight).toBeGreaterThan(-1);
  await checkInDay.click();
  await page.getByTestId('plan-day').nth(lastNight + 1).click(); // check-out day, not itself available
  await expect(checkInDay).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(s.roomName).first()).toBeVisible();
  await expectNoRawIcons(page);

  // first account action as a guest: "Seç" on a room card sends to the login form
  await page.getByRole('button', { name: 'Seç', exact: true }).first().click();
  await page.waitForURL(/\/login\?.*next=/);
  await page.locator('input[type="email"]').fill(s.customer.email);
  await page.locator('input[type="password"]').fill(s.customer.password);
  await page.getByLabel('Beni hatırla').check(); // D73: keep the session in localStorage like the other specs
  await page.locator('button[type="submit"]').click();

  // back on the planner hotel page with the same stay
  await page.waitForURL(/\/plan\/hotel\//);
  expect(new URL(page.url()).pathname).toBe(new URL(planUrl).pathname);
  await expect(page.getByRole('button', { name: /, 1\.000 TL$/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(s.roomName).first()).toBeVisible();

  // quote (price lock) -> hotel into the cart and on to the transport step
  await page.getByRole('button', { name: 'Seç', exact: true }).first().click();
  await page.waitForURL(/\/quotes\//);
  await expect(page.getByText('Fiyat kilitli')).toBeVisible();
  await expect(page.getByText(/2\.500,00/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Ulaşımı seçin' }).click();
  await page.waitForURL(/\/plan\/transport/);
  await expectNoRawIcons(page);

  // transport: the traveller gets there on their own
  await page.getByRole('button', { name: /Kendim gideceğim/ }).click();
  await expect(page.getByRole('button', { name: /Kendim gideceğim/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Devam', exact: true }).click();
  await page.waitForURL(/\/plan\/car/);
  await expect(page.getByRole('heading', { name: /^Araç kirala/ })).toBeVisible();
  await page.getByRole('link', { name: 'Sepete git' }).click();

  // cart -> order -> sandbox payment
  await page.waitForURL(/\/cart/);
  await expect(page.locator('li', { hasText: s.roomName })).toHaveCount(1);
  await page.getByRole('button', { name: 'Sepeti satın al' }).click();
  await page.waitForURL(/\/orders\?created=/);
  const orderId = new URL(page.url()).searchParams.get('created')!;
  patchState({ orderIds: [...loadState().orderIds, orderId] }); // cleaned up by global-teardown
  const order = page.locator('div.rounded-xl', { hasText: `#${orderId}` }).last();
  await expect(order).toContainText('Ödeme bekleniyor');
  await order.getByRole('button', { name: 'Ödeme yap (TEST ÖDEME)' }).click();
  await expect(order).toContainText('Onaylandı');
  await expect(order).toContainText(s.hotelName);
  await expect(order.getByAltText('Kupon QR kodu')).toBeVisible();
  await expectNoRawIcons(page);

  const t = await login(s.customer);
  const o = await api('GET', `/api/orders/${orderId}`, undefined, t.token);
  expect(o.data.status).toBe('CONFIRMED');
  expect(o.data.items[0].vertical).toBe('HOTEL');
});
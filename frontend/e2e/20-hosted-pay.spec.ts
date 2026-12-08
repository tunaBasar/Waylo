import { expect, test, type Page } from '@playwright/test';
import { api, createTrackedUser, loadState, login, patchState, psql, signIn } from './helpers';

// IYZICO-CONTRACT 3.6, 3.7. Needs the TEST hosted mode (scripts/docker-compose.hosted-test.yml). Without it the order page
// still shows the TEST buttons and this spec skips itself.
// Sources: frontend/src/components/HostedPay.tsx (hosted-pay-button, billing-*), frontend/src/app/(customer)/odeme/sonuc/page.tsx
// (payment-result with data-state), the TEST payment page of payment-service ("Başarılı ödeme", "Reddedilen ödeme").

async function createHotelOrder(token: string): Promise<string> {
  const s = loadState();
  const roomTypeId = psql('hotel_db', `SELECT id FROM room_types WHERE hotel_id='${s.hotelId}' LIMIT 1`);
  const ratePlanId = psql('hotel_db', `SELECT id FROM rate_plans WHERE hotel_id='${s.hotelId}' LIMIT 1`);
  const quote = await api('POST', '/api/quotes', {
    hotelId: s.hotelId, roomTypeId, ratePlanId, checkIn: s.checkIn, checkOut: s.checkOut, rooms: 1, adults: 2, childrenAges: [],
  }, token);
  expect(quote.status).toBeLessThan(300);
  const created = await api('POST', '/api/orders/package', { items: [{ vertical: 'HOTEL', quoteId: quote.data.quoteId }] }, token);
  expect(created.status).toBeLessThan(300);
  const id = created.data.id as string;
  patchState({ orderIds: [...loadState().orderIds, id] });
  return id;
}

async function startHostedPayment(page: Page, orderId: string) {
  await page.goto('/orders');
  const card = page.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`);
  await expect(card).toBeVisible();
  const hosted = card.getByTestId('hosted-pay-button');
  const testPay = card.getByRole('button', { name: 'Ödeme yap (TEST ÖDEME)' });
  await expect(hosted.or(testPay)).toBeVisible();
  test.skip(await testPay.isVisible(), 'TEST hosted mode is not on (scripts/docker-compose.hosted-test.yml)');
  await expect(card).toContainText('Kart bilgileriniz iyzico');
  await hosted.click();
  // first payment of a fresh customer: the billing form comes once, then the checkout continues
  const billing = card.getByTestId('billing-form');
  if (await billing.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false)) {
    await expect(billing).toContainText('Fatura bilgileri');
    await card.getByTestId('billing-phone').fill('0532 111 22 33');
    await card.getByTestId('billing-address').fill('Atatürk Caddesi No 1');
    await card.getByTestId('billing-city').fill('İstanbul');
    await card.getByTestId('billing-save').click();
  }
  await expect(page.getByText('TEST ÖDEME SAYFASI')).toBeVisible({ timeout: 20_000 });
}

test('hosted TEST payment: success returns to the result page and the order is confirmed', async ({ browser }) => {
  test.setTimeout(90_000);
  const customer = await createTrackedUser('hostok', 'Odeme');
  const ctx = await browser.newContext();
  try {
    await signIn(ctx, customer);
    const t = await login(customer);
    const orderId = await createHotelOrder(t.token);
    const page = await ctx.newPage();
    await startHostedPayment(page, orderId);
    await page.getByRole('button', { name: 'Başarılı ödeme' }).click();
    await expect(page).toHaveURL(/\/odeme\/sonuc/);
    await expect(page.getByTestId('payment-result')).toHaveAttribute('data-state', 'success', { timeout: 30_000 });
    await expect(page.getByText('Ödemeniz alındı')).toBeVisible();
    await page.getByTestId('result-order-link').click();
    await expect(page.locator(`[data-testid="order-card"][data-order-id="${orderId}"]`)).toContainText('Onaylandı', { timeout: 30_000 });
    const check = await api('GET', `/api/orders/${orderId}`, undefined, t.token);
    expect(check.data.status).toBe('CONFIRMED');
  } finally {
    await ctx.close();
  }
});

test('hosted TEST payment: a declined card shows the failure text and the customer can try again', async ({ browser }) => {
  test.setTimeout(90_000);
  const customer = await createTrackedUser('hostno', 'Odeme');
  const ctx = await browser.newContext();
  try {
    await signIn(ctx, customer);
    const t = await login(customer);
    const orderId = await createHotelOrder(t.token);
    const page = await ctx.newPage();
    await startHostedPayment(page, orderId);
    await page.getByRole('button', { name: 'Reddedilen ödeme' }).click();
    await expect(page).toHaveURL(/\/odeme\/sonuc/);
    await expect(page.getByTestId('payment-result')).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
    await expect(page.getByText('Ödeme tamamlanamadı')).toBeVisible();
    await expect(page.getByText('Tekrar deneyebilirsiniz.')).toBeVisible();
    const check = await api('GET', `/api/orders/${orderId}`, undefined, t.token);
    expect(check.data.status).toBe('PENDING');
  } finally {
    await ctx.close();
  }
});

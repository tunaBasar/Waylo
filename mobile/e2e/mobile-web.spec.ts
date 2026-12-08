import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
// Shared fixture helpers from the web e2e suite (real backend data, nothing faked).
import { loadState } from '../../frontend/e2e/helpers';

const OUT = path.resolve(__dirname, '../e2e-results');
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });

const vis = { visible: true } as const;
const OFFLINE = /^Çevrimdışısınız\. Ödeme ve sipariş/;
const bar = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).filter(vis).last();

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel('E-posta').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
}

test('mobile web: login, hotel search, cart, checkout, QR, offline, deep link', async ({ page: first, context }) => {
  let page = first;
  const s = loadState();

  // planner smoke: '/' is the guided trip planner (guest): pick a city from the list, see discover cards
  await page.goto('/');
  const planCity = page.getByLabel('Tatil şehri', { exact: true }).filter(vis);
  await expect(planCity).toBeVisible();
  await planCity.fill(s.hotelCity);
  await page.getByRole('button', { name: new RegExp(`^${s.hotelCity}, \\d+ otel$`) }).filter(vis).first().click();
  await page.getByRole('radio', { name: '1-2 ay sonra', exact: true }).filter(vis).first().click();
  await page.getByRole('button', { name: 'Otelleri göster', exact: true }).click();
  await expect(page.getByRole('button', { name: new RegExp(`^${s.hotelName}, .*gecelik .*'den başlayan$`) }).filter(vis).first()).toBeVisible();
  await shot(page, '00-planner-discover');

  // classic flow: guest browses the hotel search tab with a header login button
  await page.goto('/hotels');
  await expect(page.getByLabel('Şehir', { exact: true }).filter(vis)).toBeVisible();
  await shot(page, '01-guest-search');
  await page.getByRole('button', { name: 'Giriş yap', exact: true }).filter(vis).first().click();
  await expect(page.getByLabel('E-posta')).toBeVisible();
  await shot(page, '01b-login');
  await signIn(page, s.customer.email, s.customer.password);

  // back on the hotel search (fixture hotel has stock for 2 adults on checkIn..checkOut)
  await expect(page.getByLabel('Şehir', { exact: true }).filter(vis)).toBeVisible();
  // G12: exactly one tabs navigator after login (a hidden duplicate would add a second search form), login gone
  await expect(page.getByLabel('Şehir', { exact: true })).toHaveCount(1);
  await expect(page.getByLabel('E-posta')).toHaveCount(0);
  await page.getByLabel('Şehir', { exact: true }).fill(s.hotelCity);
  await page.getByLabel('Çıkış').fill(s.checkOut);
  await page.getByLabel('Giriş', { exact: true }).fill(s.checkIn);
  await page.getByLabel('Çıkış').fill(s.checkOut);
  await page.getByRole('button', { name: 'Ara', exact: true }).click();
  const hit = page.getByRole('button', { name: new RegExp(s.hotelName) }).filter(vis).first();
  await expect(hit).toBeVisible();
  await shot(page, '02-hotel-search');

  // detail -> quote -> cart
  await hit.click();
  await expect(page.getByText(s.roomName).filter(vis).first()).toBeVisible();
  await page.getByRole('button', { name: /^Teklif al/ }).filter(vis).first().click();
  await expect(page.getByText(/2\.500,00/).filter(vis).first()).toBeVisible();
  await expect(page.getByRole('timer', { name: /Fiyat kilitlendi: \d{2}:\d{2}/ }).filter(vis)).toBeVisible();
  await expect(page.getByText(/^\d{2}:\d{2}$/).filter(vis).first()).toBeVisible();
  await page.getByRole('button', { name: 'Sepete ekle' }).filter(vis).click();
  await expect(page.getByText('Sepete eklendi').filter(vis)).toBeVisible();
  await shot(page, '03-quote-added');
  // the bottom bar lives on the tabs screens: go back (client-side history, keeps the in-memory session)
  await page.goBack(); await page.goBack();
  await bar(page, /^Sepet(, \d+ ürün)?$/).click();
  const buy = page.getByRole('button', { name: 'Siparişi oluştur' });
  await expect(buy).toBeVisible();

  // offline: banner shown, checkout disabled
  await context.setOffline(true);
  await expect(page.getByText(OFFLINE).filter(vis)).toBeVisible();
  await expect(buy).toBeDisabled();
  await shot(page, '04-cart-offline');
  await context.setOffline(false);
  await expect(page.getByText(OFFLINE).filter(vis)).toHaveCount(0);
  await expect(buy).toBeEnabled();
  await shot(page, '05-cart-online');

  // checkout + sandbox pay -> CONFIRMED with QR
  await buy.click();
  await page.waitForURL(/\/order\/[0-9a-f-]{36}/);
  const orderId = /\/order\/([0-9a-f-]{36})/.exec(page.url())![1];
  await page.getByRole('button', { name: 'Öde (TEST ÖDEME)' }).click();
  await expect(page.getByText('Onaylandı').first()).toBeVisible();
  await expect(page.getByText('Geçerli', { exact: true }).filter(vis).first()).toBeVisible();
  await expect(page.locator('svg').filter({ has: page.locator('path') }).filter(vis).first()).toBeVisible();
  await shot(page, '06-order-confirmed-qr');

  // orders list online (fills the read-only cache), then offline shows it with the cevrimdisi note
  await page.goBack(); // order screen -> tabs (in-app history keeps the in-memory web session)
  const card = () => page.getByRole('button', { name: new RegExp(`Sipariş ${orderId.slice(0, 8)}`) }).filter(vis);
  await bar(page, 'Siparişler').click();
  await expect(card()).toBeVisible();
  await context.setOffline(true);
  await bar(page, 'Arama').click();
  await bar(page, 'Siparişler').click();
  await expect(page.getByText(OFFLINE).filter(vis)).toBeVisible();
  await expect(page.getByText(/^Çevrimdışı: .*kayıtlı liste gösteriliyor/).filter(vis)).toBeVisible();
  await expect(card()).toBeVisible();
  await shot(page, '07-orders-offline-cached');
  await context.setOffline(false);

  // deep link to the order (signed-out cold open -> login -> replayed to the order)
  const dl = await context.newPage(); // cold open in a new tab, no session
  page = dl;
  await page.goto(`/order/${orderId}`, { waitUntil: 'networkidle' });
  await expect(page.getByLabel('E-posta')).toBeVisible();
  await signIn(page, s.customer.email, s.customer.password);
  await page.waitForURL(new RegExp(`/order/${orderId}`));
  await expect(page.getByText(`Sipariş #${orderId.slice(0, 8)}`).last()).toBeVisible();
  await expect(page.getByText('Geçerli', { exact: true }).filter(vis).first()).toBeVisible();
  await expect(page.locator('svg').filter({ has: page.locator('path') }).filter(vis).first()).toBeVisible();
  await shot(page, '08-deeplink-order');

  // D72 code screens open without a session (e-mail from the query, no link token)
  await page.goto('/reset-password?email=e2e%40example.test');
  await expect(page.getByLabel('Sıfırlama kodu', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Yeni şifre', { exact: true })).toBeVisible();
  await shot(page, '09-deeplink-reset-password');
  await page.goto('/verify?email=e2e%40example.test');
  await expect(page.getByText('E-postanı doğrula').first()).toBeVisible();
  await expect(page.getByLabel('Doğrulama kodu', { exact: true })).toBeVisible();
  await shot(page, '10-verify-code');
  // links sent before the switch still open the old screen
  await page.goto('/verify?token=e2e-invalid');
  await expect(page.getByText('E-posta doğrulama').first()).toBeVisible();
  await expect(page.getByRole('alert').last()).toBeVisible();
  await shot(page, '11-deeplink-verify-invalid');
});

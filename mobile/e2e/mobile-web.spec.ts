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

  // planner smoke: the D103 home (guest): choose the window first, then pick a city in the hero search, which starts
  // the Tatil search at once, and see the hotel cards
  await page.goto('/plan');
  await expect(page.getByRole('button', { name: 'Tatil planla', exact: true }).filter(vis)).toBeVisible();
  await page.getByRole('button', { name: /^Ne zaman: / }).filter(vis).first().click();
  await page.getByRole('radio', { name: '1-2 ay sonra', exact: true }).filter(vis).first().click();
  await page.getByRole('button', { name: 'Nereye', exact: true }).filter(vis).first().click();
  await page.getByRole('textbox', { name: 'Nereye', exact: true }).filter(vis).fill(s.hotelCity);
  await page.getByRole('button', { name: new RegExp(`^${s.hotelCity}, \\d+ otel$`) }).filter(vis).first().click();
  await expect(page.getByRole('button', { name: new RegExp(`^${s.hotelName}, .*gecelik .*'den başlayan$`) }).filter(vis).first()).toBeVisible();
  await shot(page, '00-planner-discover');

  // classic flow: guest browses the hotel search tab with a header login button
  await page.goto('/hotels');
  const cityField = () => page.getByRole('button', { name: /^Şehir(: .+)?$/ });
  await expect(cityField().filter(vis)).toBeVisible();
  await shot(page, '01-guest-search');
  await page.getByRole('button', { name: 'Giriş yap', exact: true }).filter(vis).first().click();
  await expect(page.getByLabel('E-posta')).toBeVisible();
  await shot(page, '01b-login');
  await signIn(page, s.customer.email, s.customer.password);

  // back on the hotel search (fixture hotel has stock for 2 adults on checkIn..checkOut)
  await expect(cityField().filter(vis)).toBeVisible();
  // G12: exactly one tabs navigator after login (a hidden duplicate would add a second search form), login gone
  await expect(cityField()).toHaveCount(1);
  await expect(page.getByLabel('E-posta')).toHaveCount(0);
  await cityField().filter(vis).click();
  await page.getByRole('textbox', { name: 'Şehir', exact: true }).filter(vis).fill(s.hotelCity);
  await page.getByRole('button', { name: new RegExp(`^${s.hotelCity}, \\d+ otel$`) }).filter(vis).first().click();
  await page.getByLabel(/^Çıkış tarihi: /).filter(vis).fill(s.checkOut);
  await page.getByLabel(/^Giriş tarihi: /).filter(vis).fill(s.checkIn);
  await page.getByLabel(/^Çıkış tarihi: /).filter(vis).fill(s.checkOut);
  await page.getByRole('button', { name: 'Otelleri göster', exact: true }).click();
  const hit = page.getByRole('button', { name: new RegExp(s.hotelName) }).filter(vis).first();
  await expect(hit).toBeVisible();
  await shot(page, '02-hotel-search');

  // detail (room cards with "Seç") -> offer -> transport step -> car step -> cart inside the tabs
  await hit.click();
  await expect(page.getByText(s.roomName).filter(vis).first()).toBeVisible();
  await page.getByRole('button', { name: 'Seç', exact: true }).filter(vis).first().click();
  await expect(page.getByText(/2\.500,00/).filter(vis).first()).toBeVisible();
  await expect(page.getByRole('timer', { name: /Fiyat kilitlendi: \d{2}:\d{2}/ }).filter(vis)).toBeVisible();
  await expect(page.getByText(/^\d{2}:\d{2}$/).filter(vis).first()).toBeVisible();
  await page.getByRole('button', { name: 'Ulaşımı seçin', exact: true }).filter(vis).click();
  await expect(page.getByText(`${s.hotelName} sepete eklendi`).filter(vis).first()).toBeVisible();
  await shot(page, '03-quote-added');
  await page.getByRole('button', { name: 'Ulaşımı atla, araç adımına geç', exact: true }).filter(vis).click();
  await page.getByRole('button', { name: 'Araç istemiyorum', exact: true }).filter(vis).first().click();
  await page.waitForURL(/\/cart/);
  await expect(bar(page, 'Seyahatlerim')).toBeVisible();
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

  // checkout + TEST payment -> CONFIRMED with QR (the order screen is inside the orders tab)
  await buy.click();
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}/);
  const orderId = /\/orders\/([0-9a-f-]{36})/.exec(page.url())![1];
  await page.getByRole('button', { name: 'Öde (TEST ÖDEME)' }).click();
  await expect(page.getByRole('heading', { name: 'Siparişiniz onaylandı' }).filter(vis)).toBeVisible();
  await expect(page.getByText('Onaylandı').first()).toBeVisible();
  await expect(page.getByText('Geçerli', { exact: true }).filter(vis).first()).toBeVisible();
  await expect(page.getByRole('img', { name: 'QR kod' }).filter(vis).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ana sayfaya dön', exact: true }).filter(vis)).toBeVisible();
  await shot(page, '06-order-confirmed-qr');

  // orders list online (fills the read-only cache), then offline shows it with the cevrimdisi note
  const card = () => page.getByRole('button', { name: new RegExp(`Sipariş ${orderId.slice(0, 8)}`) }).filter(vis);
  await bar(page, 'Seyahatlerim').click();
  await expect(card()).toBeVisible();
  await context.setOffline(true);
  // Keşfet was loaded at page.goto('/hotels'); a tab never opened in this page load would need its lazy dev chunk from
  // Metro, which fails offline on Expo web (dev only, the app bundle is complete)
  await bar(page, 'Keşfet').click();
  await bar(page, 'Seyahatlerim').click();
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
  await page.waitForURL(new RegExp(`/orders?/${orderId}`));
  await expect(page.getByText(`Sipariş #${orderId.slice(0, 8)}`).last()).toBeVisible();
  await expect(page.getByText('Geçerli', { exact: true }).filter(vis).first()).toBeVisible();
  await expect(page.getByRole('img', { name: 'QR kod' }).filter(vis).first()).toBeVisible();
  await shot(page, '08-deeplink-order');

  // D72 code screens open without a session (e-mail from the query, no link token)
  await page.goto('/reset-password?email=e2e%40example.test');
  await expect(page.getByLabel('Sıfırlama kodu', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Yeni şifre', { exact: true })).toBeVisible();
  await shot(page, '09-deeplink-reset-password');
  await page.goto('/verify?email=e2e%40example.test');
  await expect(page.getByText('E-postanızı doğrulayın').first()).toBeVisible();
  await expect(page.getByLabel('Doğrulama kodu', { exact: true })).toBeVisible();
  await shot(page, '10-verify-code');
  // links sent before the switch still open the old screen
  await page.goto('/verify?token=e2e-invalid');
  await expect(page.getByText('E-posta doğrulama').first()).toBeVisible();
  await expect(page.getByRole('alert').last()).toBeVisible();
  await shot(page, '11-deeplink-verify-invalid');
});

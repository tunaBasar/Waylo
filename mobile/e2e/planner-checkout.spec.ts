import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
// Shared fixture helpers from the web e2e suite (real backend data, nothing faked).
import { loadState } from '../../frontend/e2e/helpers';

const OUT = path.resolve(__dirname, '../e2e-results');
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });

// Expo web keeps hidden duplicate screens mounted: always act on visible elements only.
const vis = { visible: true } as const;
const btn = (page: Page, name: string | RegExp, exact = false) =>
  page.getByRole('button', { name, exact }).filter(vis);

test('mobile planner: guest city -> hotel -> dates -> login -> quote -> cart -> order -> paid', async ({ page }) => {
  const s = loadState();

  // guest opens the guided planner and picks the fixture city
  await page.goto('/');
  const city = page.getByLabel('Tatil şehri', { exact: true }).filter(vis);
  await expect(city).toBeVisible();
  await city.fill(s.hotelCity);
  await btn(page, new RegExp(`^${s.hotelCity}, \\d+ otel$`)).first().click();
  await page.getByRole('radio', { name: '1-2 ay sonra', exact: true }).filter(vis).first().click();
  await btn(page, 'Otelleri göster', true).click();

  // discover card of the fixture hotel -> planner hotel page
  const card = btn(page, new RegExp(`^${s.hotelName}, .*gecelik .*'den başlayan$`)).first();
  await expect(card).toBeVisible();
  await shot(page, 'p1-discover');
  await card.click();

  // two available days (fixture stock is around day 50 from today)
  const days = btn(page, /^\d{1,2} [^\s,]+, [\d.]+ TL$/);
  await expect(days.first()).toBeVisible();
  await days.nth(0).click();
  await days.nth(1).click();
  await shot(page, 'p2-days-picked');

  // guest taps the room offer -> login screen
  const offer = () => btn(page, new RegExp(`^Teklif al: ${s.roomName}`)).first();
  await expect(offer()).toBeVisible();
  await offer().click();
  const email = page.getByLabel('E-posta').filter(vis).last();
  await expect(email).toBeVisible();
  await email.fill(s.customer.email);
  await page.getByLabel('Şifre', { exact: true }).filter(vis).last().fill(s.customer.password);
  await btn(page, 'Giriş yap', true).last().click();

  // back on the planner hotel page with the chosen dates kept
  await expect(page.getByLabel('E-posta').filter(vis)).toHaveCount(0);
  await expect(offer()).toBeVisible();
  await shot(page, 'p3-back-after-login');

  // quote -> add to cart
  await offer().click();
  await expect(page.getByRole('timer', { name: /Fiyat kilitlendi: \d{2}:\d{2}/ }).filter(vis)).toBeVisible();
  await btn(page, 'Sepete ekle', true).click();
  await shot(page, 'p4-hotel-added');

  // transport: own transport, then continue to the car step
  await btn(page, 'Devam: ulaşım', true).first().click();
  await btn(page, 'Kendim gideceğim', true).first().click();

  // self transport goes straight to the car step: skip to the cart
  await expect(page.getByText('Araç kiralamak ister misiniz?').filter(vis).first()).toBeVisible();
  await btn(page, 'Hayır, sepete git').first().click();
  const buy = btn(page, 'Siparişi oluştur', true).first();
  await expect(buy).toBeVisible();
  await shot(page, 'p5-cart');

  // order -> sandbox pay -> confirmed
  await buy.click();
  await page.waitForURL(/\/order\/[0-9a-f-]{36}/);
  await btn(page, 'Öde (TEST ÖDEME)', true).first().click();
  await expect(page.getByText('Onaylandı').filter(vis).first()).toBeVisible();
  await shot(page, 'p6-order-confirmed');
});

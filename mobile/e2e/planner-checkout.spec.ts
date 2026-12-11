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

test('mobile planner: guest city -> hotel -> dates -> login -> offer -> transport -> car -> cart -> order -> paid', async ({ page }) => {
  const s = loadState();

  // guest opens the D103 home (photo hero, Tatil card): the window is chosen first, because picking a city in the hero
  // search starts the Tatil search at once (PHOTO-LED-DESIGN-CONTRACT 2.1)
  await page.goto('/plan');
  await expect(btn(page, 'Tatil planla', true)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Popüler tatil şehirleri' }).filter(vis)).toBeVisible();
  await expect(btn(page, /^.+, gecelik .+'den$/).first()).toBeVisible();
  await btn(page, /^Ne zaman: /).first().click();
  await page.getByRole('radio', { name: '1-2 ay sonra', exact: true }).filter(vis).first().click();
  await btn(page, 'Nereye', true).first().click();
  await page.getByRole('textbox', { name: 'Nereye', exact: true }).filter(vis).fill(s.hotelCity);
  await btn(page, new RegExp(`^${s.hotelCity}, \\d+ otel$`)).first().click();

  // result card of the fixture hotel -> planner hotel page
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

  // guest taps "Seç" on a room card -> login screen
  const pickRoom = () => btn(page, 'Seç', true).first();
  await expect(page.getByText(s.roomName).filter(vis).first()).toBeVisible();
  await pickRoom().click();
  const email = page.getByLabel('E-posta').filter(vis).last();
  await expect(email).toBeVisible();
  await email.fill(s.customer.email);
  await page.getByLabel('Şifre', { exact: true }).filter(vis).last().fill(s.customer.password);
  await btn(page, 'Giriş yap', true).last().click();

  // back on the planner hotel page with the chosen dates kept
  await expect(page.getByLabel('E-posta').filter(vis)).toHaveCount(0);
  await expect(pickRoom()).toBeVisible();
  await shot(page, 'p3-back-after-login');

  // offer (price lock) -> "Ulaşımı seçin" adds the hotel to the cart and opens the transport step
  await pickRoom().click();
  await expect(page.getByRole('timer', { name: /Fiyat kilitlendi: \d{2}:\d{2}/ }).filter(vis)).toBeVisible();
  await btn(page, 'Ulaşımı seçin', true).click();
  await expect(page.getByText(`${s.hotelName} sepete eklendi`).filter(vis).first()).toBeVisible();
  await shot(page, 'p4-hotel-added');

  // transport: own transport goes straight to the car step
  await expect(page.getByRole('heading', { name: 'Ne ile yolculuk yapmak istersiniz?' }).filter(vis)).toBeVisible();
  await btn(page, 'Kendim gideceğim', true).first().click();
  await expect(page.getByRole('heading', { name: 'Araç kiralamak ister misiniz?' }).filter(vis)).toBeVisible();
  await btn(page, 'Araç istemiyorum', true).first().click();

  // cart inside the tabs: the D103 bottom bar stays (Ana Sayfa, Keşfet, Seyahatlerim, Favoriler, Hesap)
  await page.waitForURL(/\/cart/);
  await expect(btn(page, 'Seyahatlerim', true).last()).toBeVisible();
  const buy = btn(page, 'Siparişi oluştur', true).first();
  await expect(buy).toBeVisible();
  await shot(page, 'p5-cart');

  // order -> TEST payment -> confirmed with QR -> home
  await buy.click();
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}/);
  await btn(page, 'Öde (TEST ÖDEME)', true).first().click();
  await expect(page.getByRole('heading', { name: 'Siparişiniz onaylandı' }).filter(vis)).toBeVisible();
  await expect(page.getByRole('img', { name: 'QR kod' }).filter(vis).first()).toBeVisible();
  await shot(page, 'p6-order-confirmed');
  await btn(page, 'Ana sayfaya dön', true).first().click();
  await page.waitForURL(/\/plan(\?|$)/);
  await expect(btn(page, 'Tatil planla', true)).toBeVisible();
});
